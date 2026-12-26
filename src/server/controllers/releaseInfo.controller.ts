import type { Request, Response } from 'express';
import { ReleaseInfoService } from '../services/releaseInfo/releaseInfo.service';
import { asyncHandler } from '../utils/asyncHandler';

export class ReleaseInfoController {
  private readonly service = new ReleaseInfoService();

  getReleaseInfo = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ ...this.service.getReleaseInfo(), details: this.service.getDetails() });
  }, 'Failed to load release info.');

  getChangelog = asyncHandler(async (_req: Request, res: Response) => {
    res.json(this.service.getChangelog());
  }, 'Failed to load changelog.');
}