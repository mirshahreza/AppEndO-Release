import type { Express } from 'express';
import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { ComponentUsageController } from '../controllers/component-usage.controller';

export const mountComponentUsageRoutes = (app: Express): void => {
  const controller = new ComponentUsageController();
  const router = Router();
  const adminOnly = requireRole('ADMIN');

  router.get('/', requireAuth, adminOnly, controller.listCatalog);
  router.post('/hit', controller.recordHit);

  app.use('/api/component-usage', router);
};
