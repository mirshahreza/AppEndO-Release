import type { Request, Response } from 'express';
import { getPlatformStudioToolsConfig, savePlatformStudioToolsConfig } from '../db/studioToolsSettingsStore';
import { asyncHandler } from '../utils/asyncHandler';

export class StudioToolsSettingsController {
  constructor(private readonly settingsPath: string) {}

  get = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, config: getPlatformStudioToolsConfig(this.settingsPath) });
  });

  put = asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, config: savePlatformStudioToolsConfig(this.settingsPath, req.body) });
  });
}
