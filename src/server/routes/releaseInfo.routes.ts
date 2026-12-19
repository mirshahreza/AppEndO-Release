import type { Express } from 'express';
import { ReleaseInfoController } from '../controllers/releaseInfo.controller';

export const mountReleaseInfoRoutes = (app: Express): void => {
  const controller = new ReleaseInfoController();
  app.get('/api/release-info', controller.getReleaseInfo);
  app.get('/api/release-info/changelog', controller.getChangelog);
};