import { Router, type Express } from 'express';
import { FunctionsController } from '../controllers/functions.controller';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';
import { requireRole } from '../middleware/auth.middleware';
import type { FunctionsServiceDeps } from '../services/functions.service';
import { requireBuilderArea } from '../services/settings/builderAreaGate';
import { FunctionsService } from '../services/functions.service';

export const mountFunctionsRoutes = (app: Express, deps: FunctionsServiceDeps): void => {
  const service = new FunctionsService(deps);
  const controller = new FunctionsController(service, deps);
  const routeGuard = createBuiltInRouteGuard('ADMIN');
  const adminOnly = requireRole('ADMIN');
  const router = Router();
  // Authoring only: lists, runs and per-user / per-role access stay open.
  const authoring = requireBuilderArea('serverFunctions');

  // Studio catalog extension — mount outside built-in route guard (same path family as sandbox GET /api/functions).
  app.get('/api/functions/catalog/unused', adminOnly, controller.listUnused);

  router.get('/entity-access/:entityKind/:entityKey', controller.getEntityFunctionAccess);
  router.put('/entity-access/:entityKind/:entityKey', controller.replaceEntityFunctionAccess);
  router.get('/system', controller.listSystem);
  router.get('/', controller.list);
  // Express 4 skips path segments containing a dot unless the param pattern allows it.
  router.put('/builtin/:id([^/]+)', authoring, controller.updateBuiltIn);
  router.put('/package/:id([^/]+)', authoring, controller.updatePackage);
  router.post('/', authoring, controller.create);
  router.put('/:id([^/]+)', authoring, controller.update);
  router.delete('/:id([^/]+)', authoring, controller.remove);

  app.use('/api/functions', routeGuard, router);
};
