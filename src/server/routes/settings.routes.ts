import { Router, type Express } from 'express';
import { SettingsController } from '../controllers/settings.controller';
import { PerformanceSettingsController } from '../controllers/performanceSettings.controller';
import { MessagingSettingsController } from '../controllers/messagingSettings.controller';
import { ApiExposureStatusController } from '../controllers/apiExposureStatus.controller';
import { RouteLoadingController } from '../controllers/routeLoading.controller';
import { StudioToolsSettingsController } from '../controllers/studioToolsSettings.controller';
import { SessionContextSettingsController } from '../controllers/session-context-settings.controller';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';
import { requireRecentAuth } from '../middleware/requireRecentAuth';
import { RouteLoadingService } from '../services/routeLoading/routeLoading.service';
import { SettingsService, type SettingsServiceDeps } from '../services/settings.service';

export const mountSettingsRoutes = (app: Express, deps: SettingsServiceDeps): void => {
  const service = new SettingsService(deps);
  const controller = new SettingsController(service);
  const sessionContextController = new SessionContextSettingsController();
  const routeLoadingController = new RouteLoadingController(
    new RouteLoadingService(deps.settingsPath),
  );
  const routeGuard = createBuiltInRouteGuard('ADMIN');
  const router = Router();
  const performanceController = new PerformanceSettingsController();
  const apiExposureStatusController = new ApiExposureStatusController(deps.settingsPath);
  const messagingController = new MessagingSettingsController();
  const studioToolsController = new StudioToolsSettingsController(deps.settingsPath);

  router.get('/node', controller.getNodeSettings);
  router.put('/node', controller.putNodeSettings);
  router.get('/security', controller.getSecuritySettings);
  router.put('/security', requireRecentAuth, controller.putSecuritySettings);
  router.get('/transfer/catalog', controller.getTransferCatalog);
  router.post('/transfer/export', requireRecentAuth, controller.exportTransfer);
  router.post('/transfer/import', requireRecentAuth, controller.importTransfer);
  router.get('/export/platform', requireRecentAuth, controller.exportPlatform);
  router.post('/import/platform', requireRecentAuth, controller.importPlatform);
  router.get('/session-context', sessionContextController.list);
  router.put('/session-context', sessionContextController.save);
  router.get('/api-exposure/status', apiExposureStatusController.get);
  router.get('/performance', performanceController.get);
  router.put('/performance', performanceController.put);
  router.get('/messaging', messagingController.get);
  router.put('/messaging', messagingController.put);
  router.post('/messaging/channels', messagingController.createChannel);
  router.put('/messaging/channels/:kind/:key', messagingController.updateChannel);
  router.delete('/messaging/channels/:kind/:key', messagingController.deleteChannel);
  router.post('/messaging/test', messagingController.test);
  router.get('/route-loading/config', routeLoadingController.getAdminConfig);
  router.put('/route-loading/config', routeLoadingController.putAdminConfig);
  router.get('/studio-tools/config', studioToolsController.get);
  router.put('/studio-tools/config', studioToolsController.put);
  router.get('/', controller.get);
  // The whole settings file, with the sign-in, network and API exposure rules in it.
  router.post('/', requireRecentAuth, controller.post);

  app.use('/api/settings', routeGuard, router);
};
