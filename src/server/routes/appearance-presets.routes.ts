import { Router, type Express } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { getThemePresetById } from '../services/appearance-presets/themePresetStore';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * Read-only platform theme of one accent swatch: the locked Studio skin (#116 step 5c-2).
 * Users no longer keep their own token edits; a portal's skin is its portal theme.
 */
export const mountAppearancePresetRoutes = (app: Express): void => {
  const router = Router();

  router.get('/:swatchId', asyncHandler(async (req, res) => {
    const swatchId = String(req.params.swatchId || '').trim();
    const preset = getThemePresetById(swatchId);
    if (!preset) {
      res.status(404).json({ success: false, error: `Accent swatch "${swatchId}" not found.` });
      return;
    }
    res.json({ success: true, preset });
  }, 'Failed to load theme preset.'));

  app.use('/api/appearance/presets', requireAuth, router);
};
