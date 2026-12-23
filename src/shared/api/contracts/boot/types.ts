import type { InstallStatusResponse } from '../install/types';
import type { PlatformCulturesResponse } from '../platform/cultures';
import type { PlatformCultureTranslationsBootMeta } from '../platform/cultureTranslations';
import type { PlatformRuntimeConfig } from '../platform/types';
import type { PlatformWebFontsResponse } from '../platform/webFonts';
import type { PwaSettings } from '../settings/pwa';
import type { FeedbackBootPolicy } from '../feedback/types';
import type { PlatformRouteLoadingConfig } from '../routeLoading/schema';
import type { PlatformStudioToolsConfig } from '../studioTools/config';
import type {
  PackagePersonalShortcut,
  PackagePublicPage,
} from '../package-manifest/packageSurface';

export type AppBootResponse = {
  success: true;
  /** Set when the caller has no session. `runtimeConfig` lists are empty. */
  anonymous?: boolean;
  /** Role-filtered config document version. Present on authenticated boot heads. */
  configVersion?: string;
  roleKey?: string;
  /** Signed-in user id. Part of the config cache key so users do not share a document. */
  sessionUserId?: number | string;
  runtimeConfig: PlatformRuntimeConfig;
  cultures: PlatformCulturesResponse;
  cultureTranslations: PlatformCultureTranslationsBootMeta;
  install: InstallStatusResponse;
  /** Enabled package ids (install-state, runtime on). */
  enabledPackages: string[];
  /** Signed-in personal My shortcuts contributed by enabled packages (#206). */
  packagePersonalShortcuts?: PackagePersonalShortcut[];
  /** Public chrome-less package pages, including anonymous boot (#206). */
  packagePublicPages?: PackagePublicPage[];
  pwa: PwaSettings;
  webFonts: PlatformWebFontsResponse['fonts'];
  feedbackPolicy: FeedbackBootPolicy;
  routeLoading: PlatformRouteLoadingConfig;
  studioTools: PlatformStudioToolsConfig;
};
