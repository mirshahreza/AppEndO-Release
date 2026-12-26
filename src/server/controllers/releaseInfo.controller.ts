import type { Request, Response } from 'express';
import { ReleaseInfoService } from '../services/releaseInfo/releaseInfo.service';
import { normalizeAuthRoles } from '../middleware/auth.middleware';
import { asyncHandler } from '../utils/asyncHandler';

export class ReleaseInfoController {
  private readonly service = new ReleaseInfoService();

  getReleaseInfo = asyncHandler(async (req: Request, res: Response) => {
    const info = this.service.getReleaseInfo();
    const roles = normalizeAuthRoles(req);
    const privileged = roles.includes('ADMIN') || roles.includes('DEVELOPER');
    res.json(privileged ? { ...info, details: this.service.getDetails() } : info);
  }, 'Failed to load release info.');

  getChangelog = asyncHandler(async (_req: Request, res: Response) => {
    res.json(this.service.getChangelog());
  }, 'Failed to load changelog.');
}