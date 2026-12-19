import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { parsePerformanceSettingsInput } from '../domain/perf/performanceSettings';
import {
  getPerformanceSettingsView,
  savePerformanceSettings,
} from '../services/settings/performanceSettings.service';

export class PerformanceSettingsController {
  get = asyncHandler(async (_req: Request, res: Response) => {
    const view = await getPerformanceSettingsView();
    res.json({ success: true, ...view });
  }, 'Failed to load performance settings.');

  put = asyncHandler(async (req: Request, res: Response) => {
    const parsed = parsePerformanceSettingsInput(req.body ?? {});
    if ('error' in parsed) {
      res.status(400).json({ success: false, error: parsed.error });
      return;
    }
    const actorId = typeof req.auth?.userId === 'number' ? req.auth.userId : null;
    try {
      const view = await savePerformanceSettings(parsed.settings, actorId);
      res.json({ success: true, ...view });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to save performance settings.';
      const status = /ALTER SETTINGS/i.test(message) ? 403 : 500;
      res.status(status).json({ success: false, error: message });
    }
  }, 'Failed to save performance settings.');
}
