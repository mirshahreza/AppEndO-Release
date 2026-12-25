import type { AppBootResponse } from '../../../shared/api/contracts/boot/types';
import type { PlatformRuntimeConfig } from '../../../shared/api/contracts/platform/types';
import { canAccessManagedFunction } from '../../../shared/api/contracts/server-functions/accessControl';
import { parsePlatformRouteBindingAuth } from '../../../shared/api/contracts/platform/platformAccessControl';
import { getPlatformRuntimeConfig } from '../platform/platformRuntimeConfig.service';
import { getDefaultPlatformCultureSettingsService } from '../platform/platformCultureSettings.service';
import { getDefaultPlatformWebFontsService } from '../platform/platformWebFonts.service';
import { readCultureTranslationsBootMeta } from '../platform/platformCultureTranslations.service';
import { getActiveNodeFeatures } from '../node/activeNode';
import { InstallService } from '../install/install.service';
import { PwaService } from '../pwa.service';
import { FeedbackService } from '../feedback/feedback.service';
import { RouteLoadingService } from '../routeLoading/routeLoading.service';
import { getPlatformStudioToolsConfig } from '../../db/studioToolsSettingsStore';
import { getEnabledInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
import { readOrComputeBootPayload } from './bootPayloadCache';
import { packageCultureTranslationsTag } from '../package-runtime/packageCultureTranslations.service';
import { collectPackageSurfaceContributions } from '../package-runtime/packageSurfaceContributions.service';

export class BootService {
  constructor(private readonly settingsPath: string) {}

  private cultureService: ReturnType<typeof getDefaultPlatformCultureSettingsService> | null = null;
  private webFontsService: ReturnType<typeof getDefaultPlatformWebFontsService> | null = null;
  private feedbackService: FeedbackService | null = null;
  private routeLoadingService: RouteLoadingService | null = null;
  private installService: InstallService | null = null;
  private pwaService: PwaService | null = null;

  async getBootPayload(): Promise<AppBootResponse> {
    const payload = await readOrComputeBootPayload(() => this.buildBootPayload());
    // The payload is cached; installed packages' translations tag is read fresh (cached by its own signature).
    // Nodes can share that cache, so what this node offers is added after it.
    return {
      ...payload,
      nodeFeatures: getActiveNodeFeatures(),
      cultureTranslations: { ...payload.cultureTranslations, packagesTag: packageCultureTranslationsTag() },
    };
  }

  /** Login and other anonymous callers. Omits the runtime config document. */
  async getAnonymousBoot(): Promise<AppBootResponse> {
    const full = await this.getBootPayload();
    return {
      ...full,
      anonymous: true,
      runtimeConfig: {
        mounts: [],
        shells: [],
        shellRules: [],
        pageModules: [],
        bindings: [],
        navigations: [],
        version: full.runtimeConfig.version,
      },
      cultureTranslations: {
        revision: full.cultureTranslations.revision,
        packagesTag: full.cultureTranslations.packagesTag,
        cultureOverrides: {},
      },
      webFonts: [],
      enabledPackages: full.enabledPackages,
      packagePersonalShortcuts: [],
      packagePublicPages: full.packagePublicPages,
    };
  }

  filterRuntimeConfigForRoles(
    config: PlatformRuntimeConfig,
    roles: string[],
  ): PlatformRuntimeConfig {
    const normalized = roles.map((role) => role.toUpperCase());
    if (normalized.includes('ADMIN')) {
      return config;
    }
    const principal = {
      isAuthenticated: true,
      isAdmin: normalized.includes('ADMIN'),
      roles: normalized,
    };
    const bindings = config.bindings.filter((binding) => canAccessManagedFunction(
      principal,
      parsePlatformRouteBindingAuth(binding.auth),
    ));
    const pageKeys = new Set(bindings.map((binding) => binding.pageKey));
    const roleKey = normalized.slice().sort().join(',') || 'none';
    return {
      ...config,
      bindings,
      pageModules: config.pageModules.filter((page) => pageKeys.has(page.pageKey)),
      navigations: config.navigations,
      version: `${config.version}:r${roleKey}`,
    };
  }

  private async buildBootPayload(): Promise<AppBootResponse> {
    const cultureService = this.cultureService ?? getDefaultPlatformCultureSettingsService();
    this.cultureService = cultureService;
    const webFontsService = this.webFontsService ?? getDefaultPlatformWebFontsService();
    this.webFontsService = webFontsService;
    const feedbackService = this.feedbackService ?? new FeedbackService(this.settingsPath);
    this.feedbackService = feedbackService;
    const routeLoadingService = this.routeLoadingService ?? new RouteLoadingService(this.settingsPath);
    this.routeLoadingService = routeLoadingService;
    const installService = this.installService ?? new InstallService({ settingsPath: this.settingsPath });
    this.installService = installService;
    const pwaService = this.pwaService ?? new PwaService({ settingsPath: this.settingsPath });
    this.pwaService = pwaService;

    const [
      runtimeConfig,
      culturesResult,
      installResult,
      cultureTranslations,
      feedbackPolicy,
      routeLoading,
      enabledPackages,
      packageSurfaces,
      pwa,
      webFonts,
    ] = await Promise.all([
      getPlatformRuntimeConfig(),
      Promise.resolve(cultureService.getCultures()),
      // Sent before sign-in: the gate only, never the database or mail drafts.
      installService.getInstallGateStatus(),
      Promise.resolve(readCultureTranslationsBootMeta(this.settingsPath)),
      feedbackService.getBootPolicy(),
      Promise.resolve(routeLoadingService.getConfig()),
      Promise.resolve([...getEnabledInstalledVersionsMap().keys()]),
      Promise.resolve(collectPackageSurfaceContributions()),
      Promise.resolve(pwaService.readConfig()),
      Promise.resolve(webFontsService.listFonts().fonts),
    ]);

    return {
      success: true,
      runtimeConfig,
      cultures: culturesResult.body,
      cultureTranslations: {
        revision: cultureTranslations.revision,
        cultureOverrides: cultureTranslations.cultureOverrides,
      },
      install: installResult.body,
      enabledPackages,
      packagePersonalShortcuts: packageSurfaces.personalShortcuts,
      packagePublicPages: packageSurfaces.publicPages,
      pwa,
      webFonts,
      feedbackPolicy,
      routeLoading,
      studioTools: getPlatformStudioToolsConfig(this.settingsPath),
      nodeFeatures: getActiveNodeFeatures(),
    };
  }
}
