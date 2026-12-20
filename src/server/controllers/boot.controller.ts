import type { Request, Response } from 'express';
import { BootService } from '../services/boot/boot.service';
import { asyncHandler } from '../utils/asyncHandler';

export class BootController {
  constructor(private readonly settingsPath: string) {}

  getBoot = asyncHandler(async (req: Request, res: Response) => {
    const service = new BootService(this.settingsPath);
    if (!req.auth?.userId) {
      const payload = await service.getAnonymousBoot();
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(payload);
      return;
    }
    const full = await service.getBootPayload();
    const runtimeConfig = service.filterRuntimeConfigForRoles(full.runtimeConfig, req.auth.roles ?? []);
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({
      ...full,
      anonymous: false,
      configVersion: runtimeConfig.version,
      roleKey: (req.auth.roles ?? []).map((role) => role.toUpperCase()).sort().join(','),
      runtimeConfig: {
        mounts: [],
        shells: [],
        shellRules: [],
        pageModules: [],
        bindings: [],
        navigations: [],
        version: runtimeConfig.version,
      },
      cultureTranslations: {
        revision: full.cultureTranslations.revision,
        packagesTag: full.cultureTranslations.packagesTag,
        cultureOverrides: {},
      },
      webFonts: [],
      enabledPackages: full.enabledPackages,
      sessionUserId: req.auth.userId,
    });
  }, 'Failed to load application boot payload.');

  getBootConfig = asyncHandler(async (req: Request, res: Response) => {
    const service = new BootService(this.settingsPath);
    const full = await service.getBootPayload();
    const runtimeConfig = service.filterRuntimeConfigForRoles(full.runtimeConfig, req.auth?.roles ?? []);
    const body = {
      success: true as const,
      runtimeConfig,
      cultureTranslations: full.cultureTranslations,
      enabledPackages: full.enabledPackages,
      webFonts: full.webFonts,
      feedbackPolicy: full.feedbackPolicy,
    };
    const etag = `"boot-${req.auth?.userId ?? 'anon'}-${runtimeConfig.version}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=300');
    const ifNoneMatch = typeof req.headers['if-none-match'] === 'string' ? req.headers['if-none-match'] : '';
    if (ifNoneMatch.split(',').some((token) => token.trim() === etag)) {
      res.status(304).end();
      return;
    }
    res.json(body);
  }, 'Failed to load versioned boot config.');
}
