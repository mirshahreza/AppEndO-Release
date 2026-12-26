import type { Express } from 'express';
import { requireAdminOrDeveloper, requireAuth } from '../middleware/auth.middleware';
import { ReleaseInfoController } from '../controllers/releaseInfo.controller';

export const mountReleaseInfoRoutes = (app: Express): void => {
  const controller = new ReleaseInfoController();
  // Versions, commit and release notes tell an attacker what runs here: only ADMIN and DEVELOPER read them.
  app.get('/api/release-info', requireAuth, requireAdminOrDeveloper, controller.getReleaseInfo);
  app.get('/api/release-info/changelog', requireAuth, requireAdminOrDeveloper, controller.getChangelog);
};