import { Router, type Express } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import type { EdgeDbQueryFn } from '../services/server-function.service';
import { DataApiController } from '../controllers/data-api.controller';
import { EdgeModelService } from '../services/data-api/edgeModelService';
import { EdgeApiService } from '../services/data-api/edgeApiService';
import { DataApiExecutor } from '../services/data-api/dataApiExecutor';
import { EdgeModelDatasheetService } from '../services/data-api/edgeModelDatasheet.service';
import { getDataSourcesFromSettings } from '../db/dataSourcesStore';
import { ensureEdgeApiStoreDirs } from '../services/data-api/edgeApiStore';
import { ensureEdgeModelStoreDirs } from '../services/data-api/edgeModelStore';
import { ensureEdgeModelStudioMetaStoreDirs } from '../services/data-api/edgeModelStudioMetaStore';
import { reconcileDeletedEdgeCapabilities } from '../services/data-api/edgeCapabilityDeleteCleanup';

type DataApiRoutesDeps = {
  settingsPath: string;
  edgeDbQuery: EdgeDbQueryFn;
};

export const mountDataApiRoutes = (app: Express, deps: DataApiRoutesDeps): void => {
  ensureEdgeModelStoreDirs();
  ensureEdgeApiStoreDirs();
  ensureEdgeModelStudioMetaStoreDirs();
  reconcileDeletedEdgeCapabilities();

  const getDataSources = () => getDataSourcesFromSettings(deps.settingsPath);
  const edgeModelService = new EdgeModelService({
    settingsPath: deps.settingsPath,
    edgeDbQuery: deps.edgeDbQuery,
    getDataSources,
  });
  const edgeApiService = new EdgeApiService(new DataApiExecutor({ getDataSources }));
  const datasheetService = new EdgeModelDatasheetService(getDataSources);
  const controller = new DataApiController(edgeModelService, edgeApiService, datasheetService);
  const adminOnly = requireRole('ADMIN');
  const portalRuntimeRouter = Router();
  portalRuntimeRouter.get('/resolve-edge-model', controller.resolveEdgeModelForListEndpoint);
  portalRuntimeRouter.get('/models/:id/query-surfaces/runtime', controller.getModelQuerySurfaceRuntime);

  const router = Router();

  router.get('/models', adminOnly, controller.listModels);
  router.post('/models/import', adminOnly, controller.importModel);
  // Specific suffixes before `/models/:id` so they never compete with the bare id route.
  router.get('/models/:id/studio-meta', adminOnly, controller.getModelStudioMeta);
  router.put('/models/:id/studio-meta', adminOnly, controller.upsertModelStudioMeta);
  router.patch('/models/:id/studio-meta', adminOnly, controller.upsertModelStudioMeta);
  router.get('/models/:id/query-surface-binding', adminOnly, controller.getModelQuerySurfaceBinding);
  router.put('/models/:id/query-surface-binding', adminOnly, controller.saveModelQuerySurfaceBinding);
  router.post('/models/:id/refresh', adminOnly, controller.refreshModel);
  router.post('/models/:id/datasheet/query', adminOnly, controller.queryDatasheet);
  router.get('/models/:id/datasheet', adminOnly, controller.queryDatasheet);
  router.post('/models/:id/datasheet/row/delete', adminOnly, controller.deleteDatasheetRow);
  router.post('/models/:id/datasheet/row', adminOnly, controller.commitDatasheetRow);
  router.get('/models/:id', adminOnly, controller.getModel);
  router.patch('/models/:id', adminOnly, controller.patchModel);
  router.delete('/models/:id', adminOnly, controller.deleteModel);
  router.get('/explorer/catalog', adminOnly, controller.explorerCatalog);

  router.get('/definitions', adminOnly, controller.listDefinitions);
  router.post('/definitions', adminOnly, controller.createDefinition);
  router.get('/definitions/:id', adminOnly, controller.getDefinition);
  router.patch('/definitions/:id', adminOnly, controller.patchDefinition);
  router.post('/definitions/:id/publish', adminOnly, controller.publishDefinition);
  router.post('/definitions/:id/unpublish', adminOnly, controller.unpublishDefinition);
  router.post('/definitions/:id/try', adminOnly, controller.tryDefinition);
  router.post('/definitions/:id/export', adminOnly, controller.exportDefinition);
  router.delete('/definitions/:id', adminOnly, controller.deleteDefinition);

  app.use('/api/data-api', requireAuth, portalRuntimeRouter);
  app.use('/api/data-api', adminOnly, router);
};
