import { Router, type Express, type NextFunction, type Request, type Response } from 'express';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';
import { requireAdminOrDeveloper, requireAuth } from '../middleware/auth.middleware';
import { draftChatDescription } from '../services/api-catalog/chatDescriptionDraft.service';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiCatalogAdminService } from '../services/api-catalog/apiCatalogAdmin.service';
import { ApiCatalogConnectionFamiliesService } from '../services/api-catalog/apiCatalogConnectionFamilies.service';

/** #321 — API catalog admin API (Settings → API catalog). Admin only. */

const actorIdOf = (req: Request): number | null => {
  const id = Number(req.auth?.userId);
  return Number.isFinite(id) && id > 0 ? id : null;
};

export const mountApiCatalogRoutes = (app: Express, deps: {
  settingsPath: string;
  aiChatRateLimiter: (req: Request, res: Response, next: NextFunction) => void;
}): void => {
  // #31 (decision 13) — the assistant drafts a runtime API's chat description for its builder
  // (admins and developers). Registered before the admin-only router so developers reach it.
  app.post(
    '/api/api-catalog/draft-description',
    requireAuth,
    requireAdminOrDeveloper,
    deps.aiChatRateLimiter,
    asyncHandler(async (req: Request, res: Response) => {
      res.json(await draftChatDescription(req.body));
    }, 'Failed to draft the chat description.'),
  );

  const service = new ApiCatalogAdminService(deps.settingsPath);
  const families = new ApiCatalogConnectionFamiliesService();
  const router = Router();

  router.get('/settings', asyncHandler(async (_req: Request, res: Response) => {
    res.json(await service.getSettings());
  }, 'Failed to load API catalog settings.'));

  router.put('/settings', asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.setEnabled(req.body));
  }, 'Failed to save API catalog settings.'));

  router.patch('/catalogs/:id/attached', asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.setAttached(String(req.params.id), req.body, actorIdOf(req)));
  }, 'Failed to change the catalog.'));

  router.get('/operations', asyncHandler(async (_req: Request, res: Response) => {
    res.json({ items: await service.listOperations() });
  }, 'Failed to load operations.'));

  router.put('/operations/:id/override', asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.setOverride(String(req.params.id), req.body, actorIdOf(req)));
  }, 'Failed to save the operation override.'));

  router.get('/call-log', asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.listCallLog((req.query || {}) as Record<string, unknown>));
  }, 'Failed to load the call log.'));

  // #582 — call quotas.
  router.get('/quotas', asyncHandler(async (_req: Request, res: Response) => {
    res.json({ items: await service.listQuotas() });
  }, 'Failed to load call quotas.'));

  router.post('/quotas', asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json(await service.createQuota(req.body, actorIdOf(req)));
  }, 'Failed to create the call quota.'));

  router.put('/quotas/:id', asyncHandler(async (req: Request, res: Response) => {
    res.json(await service.updateQuota(String(req.params.id), req.body, actorIdOf(req)));
  }, 'Failed to save the call quota.'));

  router.delete('/quotas/:id', asyncHandler(async (req: Request, res: Response) => {
    await service.deleteQuota(String(req.params.id));
    res.status(204).end();
  }, 'Failed to delete the call quota.'));

  router.get('/connection-families', asyncHandler(async (_req: Request, res: Response) => {
    res.json({ items: await families.listFamilies() });
  }, 'Failed to load connection families.'));

  router.post('/connection-families', asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json(await families.createFamily(req.body, actorIdOf(req)));
  }, 'Failed to create the connection family.'));

  router.get('/connection-families/:id', asyncHandler(async (req: Request, res: Response) => {
    res.json(await families.getFamily(String(req.params.id)));
  }, 'Failed to load the connection family.'));

  router.patch('/connection-families/:id', asyncHandler(async (req: Request, res: Response) => {
    res.json(await families.updateFamily(String(req.params.id), req.body, actorIdOf(req)));
  }, 'Failed to update the connection family.'));

  router.delete('/connection-families/:id', asyncHandler(async (req: Request, res: Response) => {
    await families.deleteFamily(String(req.params.id));
    res.status(204).end();
  }, 'Failed to delete the connection family.'));

  router.put('/connection-families/:id/admin-secret', asyncHandler(async (req: Request, res: Response) => {
    res.json(await families.setAdminSecret(String(req.params.id), req.body));
  }, 'Failed to save the admin secret.'));

  router.delete('/connection-families/:id/admin-secret', asyncHandler(async (req: Request, res: Response) => {
    res.json(await families.clearAdminSecret(String(req.params.id)));
  }, 'Failed to clear the admin secret.'));

  app.use('/api/api-catalog', createBuiltInRouteGuard('ADMIN'), router);
};
