import { Router, type Express, type Request, type Response } from 'express';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';
import { asyncHandler } from '../utils/asyncHandler';
import { buildNoncePageCsp, createCspNonce } from '../utils/inlineHtml';
import { ApiCatalogUserConnectionsService } from '../services/api-catalog/apiCatalogUserConnections.service';
import {
  buildApiCatalogOAuthCallbackHtml,
  completeApiCatalogOAuthCallback,
  getApiCatalogOAuthSessionStatus,
  startApiCatalogOAuth,
} from '../services/api-catalog/apiCatalogConnectionOAuth.service';
import { proxyUserConnectionCall } from '../services/api-catalog/apiCatalogOutboundProxy.service';

/** #321 phase 5 — signed-in user connection APIs (My connections backend). */

const userIdOf = (req: Request): number => {
  const id = Number(req.auth?.userId);
  if (!Number.isFinite(id) || id <= 0) throw new Error('Authenticated user id is required.');
  return id;
};

export const mountApiCatalogUserRoutes = (app: Express): void => {
  const service = new ApiCatalogUserConnectionsService();
  const router = Router();

  router.get('/connection-families', asyncHandler(async (_req: Request, res: Response) => {
    res.json({ items: await service.listConnectableFamilies() });
  }, 'Failed to load connection families.'));

  router.get('/connections', asyncHandler(async (req: Request, res: Response) => {
    res.json({ items: await service.listForUser(userIdOf(req)) });
  }, 'Failed to load your connections.'));

  router.post('/connections/api-key', asyncHandler(async (req: Request, res: Response) => {
    res.status(201).json(await service.connectApiKey(userIdOf(req), req.body));
  }, 'Failed to save the API key connection.'));

  router.delete('/connections/:id', asyncHandler(async (req: Request, res: Response) => {
    await service.disconnect(userIdOf(req), String(req.params.id));
    res.status(204).end();
  }, 'Failed to disconnect.'));

  router.post('/oauth/:familyId/start', asyncHandler(async (req: Request, res: Response) => {
    res.json(await startApiCatalogOAuth(userIdOf(req), String(req.params.familyId), req.query));
  }, 'Failed to start OAuth.'));

  router.get('/oauth/session/:sessionId', asyncHandler(async (req: Request, res: Response) => {
    res.json({ session: getApiCatalogOAuthSessionStatus(String(req.params.sessionId)) });
  }, 'Failed to read OAuth session.'));

  router.post('/proxy/call', asyncHandler(async (req: Request, res: Response) => {
    res.json(await proxyUserConnectionCall(userIdOf(req), req.body, req.auth?.roles ?? []));
  }, 'Failed to run the outbound request.'));

  app.use('/api/api-catalog/user', createBuiltInRouteGuard('authenticated'), router);
};

export const mountApiCatalogOAuthCallbackRoute = (app: Express): void => {
  app.get('/api/api-catalog/user/oauth/callback', asyncHandler(async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oauthError = typeof req.query.error === 'string' && req.query.error.trim()
      ? req.query.error.trim()
      : undefined;
    const nonce = createCspNonce();
    res.set('Cache-Control', 'no-store');
    res.set('Content-Security-Policy', buildNoncePageCsp(nonce));

    if (!oauthError && (!code.trim() || !state.trim())) {
      res.status(400).type('html').send(buildApiCatalogOAuthCallbackHtml('unknown', {
        status: 'error',
        error: 'oauth_missing_parameters',
      }, nonce));
      return;
    }

    const { sessionId, result } = oauthError
      ? await completeApiCatalogOAuthCallback('', state, oauthError)
      : await completeApiCatalogOAuthCallback(code, state);
    res.type('html').send(buildApiCatalogOAuthCallbackHtml(sessionId, result, nonce));
  }, 'Failed to complete OAuth callback.'));
};