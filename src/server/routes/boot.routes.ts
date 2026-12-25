import type { Express } from 'express';
import { BootController } from '../controllers/boot.controller';
import { optionalAuth } from '../middleware/auth.middleware';

type BootRoutesDeps = {
  settingsPath: string;
};

export const mountBootRoutes = (app: Express, deps: BootRoutesDeps): void => {
  const controller = new BootController(deps.settingsPath);
  app.get('/api/boot', optionalAuth, controller.getBoot);
};
