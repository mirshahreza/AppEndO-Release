import type { Express } from 'express';
import { Router } from 'express';
import { PwaController } from '../controllers/pwa.controller';
import { requireRole } from '../middleware/auth.middleware';
import { PwaService, type PwaServiceDeps } from '../services/pwa.service';
import { uploadSingle } from '../utils/uploadStorage';

const receiveIcon = uploadSingle('file', { maxFileBytes: 5 * 1024 * 1024 });

export const mountPwaRoutes = (app: Express, deps: PwaServiceDeps): void => {
  const service = new PwaService(deps);
  const controller = new PwaController(service);
  const adminOnly = requireRole('ADMIN');

  const publicRouter = Router();
  publicRouter.get('/config', controller.getConfig);
  publicRouter.get('/portal-name/:segment', controller.getPortalName);
  publicRouter.get('/icons/:slot/file', controller.getIconFile);
  app.use('/api/pwa', publicRouter);
  app.get('/manifest.webmanifest', controller.getManifest);

  const adminRouter = Router();
  adminRouter.post('/icons/:slot/upload', receiveIcon, controller.uploadIcon);
  adminRouter.delete('/icons/:slot', controller.deleteIcon);
  app.use('/api/pwa', adminOnly, adminRouter);
};
