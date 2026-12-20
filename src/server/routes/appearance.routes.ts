import { Router, type Express, type Response } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import {
  resetUserShellExperienceToPortalDefaults,
  updateUserShellExperience,
  writePortalShellAppearanceDefaults,
} from '../services/appearance/appearance.service';
import { buildAppearanceSessionCached } from '../services/appearance/appearanceSessionCache';
import {
  PortalThemeError,
  readPortalThemeView,
  resetPortalTheme,
  savePortalTheme,
  saveStudioDefaultAccent,
} from '../services/appearance/portalTheme.service';
import type { ActorContext } from '../types/requestContext';
import { asyncHandler } from '../utils/asyncHandler';

const actorFromRequest = (req: {
  auth?: { userId?: number; email?: string; role?: string; roles?: string[] };
}): ActorContext => {
  const roles = req.auth?.roles ?? (req.auth?.role ? [req.auth.role] : []);
  const isAdmin = roles.some((role) => role.toUpperCase() === 'ADMIN');
  return {
    userId: Number(req.auth?.userId ?? 0),
    email: req.auth?.email,
    role: req.auth?.role,
    isAdmin,
  };
};

const sendPortalThemeError = (res: Response, error: unknown): boolean => {
  if (!(error instanceof PortalThemeError)) {
    return false;
  }
  res.status(error.statusCode).json({
    success: false,
    error: error.message,
    ...(error.contrast ? { contrast: error.contrast } : {}),
  });
  return true;
};

export const mountAppearanceRoutes = (app: Express): void => {
  const router = Router();
  const adminOnly = requireRole('ADMIN');

  router.get(
    '/session',
    asyncHandler(async (req, res) => {
      const userId = req.auth?.userId;
      if (!userId) {
        res.status(401).json({ success: false, error: 'Unauthorized.' });
        return;
      }

      const mountId = String(req.query.mountId ?? 'studio').trim();
      const session = await buildAppearanceSessionCached(userId, mountId, req.auth?.roles);
      res.setHeader('Cache-Control', 'private, max-age=30');
      res.json(session);
    }, 'Failed to load appearance session.'),
  );

  router.put(
    '/me',
    asyncHandler(async (req, res) => {
      const userId = req.auth?.userId;
      if (!userId) {
        res.status(401).json({ success: false, error: 'Unauthorized.' });
        return;
      }

      const next = await updateUserShellExperience(actorFromRequest(req), userId, req.body);
      res.json({ success: true, userExperience: next });
    }, 'Failed to save shell experience.'),
  );

  router.post(
    '/me/reset',
    asyncHandler(async (req, res) => {
      const userId = req.auth?.userId;
      if (!userId) {
        res.status(401).json({ success: false, error: 'Unauthorized.' });
        return;
      }

      await resetUserShellExperienceToPortalDefaults(actorFromRequest(req), userId);
      const mountId = String(req.query.mountId ?? 'studio').trim();
      const session = await buildAppearanceSessionCached(userId, mountId, req.auth?.roles);
      res.json(session);
    }, 'Failed to reset shell experience.'),
  );

  router.put(
    '/portal-defaults/:mountId',
    adminOnly,
    asyncHandler(async (req, res) => {
      const userId = req.auth?.userId;
      if (!userId) {
        res.status(401).json({ success: false, error: 'Unauthorized.' });
        return;
      }

      const mountId = String(req.params.portal ?? '').trim();
      const portalDefaults = await writePortalShellAppearanceDefaults(
        actorFromRequest(req),
        mountId,
        req.body,
      );
      res.json({ success: true, mountId, portalDefaults });
    }, 'Failed to save portal appearance defaults.'),
  );

  router.get(
    '/portal-theme/:portal',
    asyncHandler(async (req, res) => {
      const view = await readPortalThemeView(String(req.params.portal ?? ''));
      res.setHeader('Cache-Control', 'private, max-age=30');
      res.json({ success: true, ...view });
    }, 'Failed to load portal theme.'),
  );

  router.put(
    '/portal-theme/:portal',
    adminOnly,
    asyncHandler(async (req, res) => {
      try {
        const view = await savePortalTheme(actorFromRequest(req), String(req.params.portal ?? ''), req.body);
        res.json({ success: true, ...view });
      } catch (error) {
        if (!sendPortalThemeError(res, error)) throw error;
      }
    }, 'Failed to save portal theme.'),
  );

  router.delete(
    '/portal-theme/:portal',
    adminOnly,
    asyncHandler(async (req, res) => {
      try {
        const view = await resetPortalTheme(actorFromRequest(req), String(req.params.portal ?? ''));
        res.json({ success: true, ...view });
      } catch (error) {
        if (!sendPortalThemeError(res, error)) throw error;
      }
    }, 'Failed to reset portal theme.'),
  );

  router.put(
    '/studio-default-accent',
    adminOnly,
    asyncHandler(async (req, res) => {
      try {
        const studioDefaultAccentHex = await saveStudioDefaultAccent(actorFromRequest(req), req.body);
        res.json({ success: true, studioDefaultAccentHex });
      } catch (error) {
        if (!sendPortalThemeError(res, error)) throw error;
      }
    }, 'Failed to save the Studio default accent.'),
  );

  app.use('/api/appearance', requireAuth, router);
};
