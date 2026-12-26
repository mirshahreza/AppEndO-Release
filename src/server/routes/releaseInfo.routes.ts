import type { Express } from 'express';
import { optionalAuth } from '../middleware/auth.middleware';
import { ReleaseInfoController } from '../controllers/releaseInfo.controller';

export const mountReleaseInfoRoutes = (app: Express): void => {
  const controller = new ReleaseInfoController();
  // Public; an ADMIN or DEVELOPER session also gets the platform version and the installed packages.
  app.get('/api/release-info', optionalAuth, controller.getReleaseInfo);
  app.get('/api/release-info/changelog', controller.getChangelog);
};