import type { Request, Response } from 'express';
import { readSettingsObject } from '../config/settingsFile';
import { describeApiExposure } from '../middleware/apiExposureGuard';
import { asyncHandler } from '../utils/asyncHandler';

/** Settings → Production guide: does nginx forward the client IP, and which API limits apply (#290). */
export class ApiExposureStatusController {
  constructor(private readonly settingsPath: string) {}

  get = asyncHandler(async (req: Request, res: Response) => {
    const raw = readSettingsObject(this.settingsPath).apiExposure;
    res.json({ success: true, ...describeApiExposure(req, raw) });
  }, 'Failed to load API exposure status.');
}
