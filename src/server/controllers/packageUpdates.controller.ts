import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import {
  checkPackageUpdates,
  readPackageUpdates,
  savePackageCatalogSettings,
} from '../services/package-updates/packageUpdates.service';

/** Update notices for admins (#290). Mounted behind the admin guard of /api/packages. */
export class PackageUpdatesController {
  read = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, updates: readPackageUpdates() });
  }, 'Failed to read the available updates.');

  check = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, updates: await checkPackageUpdates() });
  }, 'Failed to check for updates.');

  saveSettings = asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, updates: await savePackageCatalogSettings(req.body, req.auth?.userId ?? null) });
  }, 'Failed to save the update settings.');
}
