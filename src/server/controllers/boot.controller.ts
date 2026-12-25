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
      roleKey: (req.auth.roles ?? []).map((role) => role.toUpperCase()).sort().join(','),
      runtimeConfig,
      sessionUserId: req.auth.userId,
    });
  }, 'Failed to load application boot payload.');
}
