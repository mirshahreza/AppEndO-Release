import { Router, type Express } from 'express';
import { PackageMarketController } from '../controllers/packageMarket.controller';
import { requireRole } from '../middleware/auth.middleware';

/** The part of the package market the chat may read. Installing stays in the panel, under `/api/packages`. */
export const mountPackageMarketRoutes = (app: Express): void => {
  const controller = new PackageMarketController();
  const router = Router();

  router.get('/suggestions', controller.suggest);

  app.use('/api/package-market', requireRole('ADMIN'), router);
};
