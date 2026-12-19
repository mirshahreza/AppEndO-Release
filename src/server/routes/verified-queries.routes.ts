import { Router, type Express, type Request, type Response } from 'express';
import {
  saveVerifiedQueryInputSchema,
  updateVerifiedQueryInputSchema,
} from '../../shared/api/contracts/verified-queries';
import { HttpError, isHttpError } from '../errors/HttpError';
import { requireAdminOrDeveloper, requireAuth } from '../middleware/auth.middleware';
import {
  getVerifiedQueriesService,
  type VerifiedQueriesService,
  type VerifiedQueryCaller,
} from '../services/api-catalog/verifiedQueries.service';
import { asyncHandler } from '../utils/asyncHandler';
import { toFunctionDocAccessPrincipal } from '../utils/functionDocAccess';

/**
 * #31 decision 16 — the verified-query library (Data Studio → Verified queries, and "Save as
 * verified query" in the chat). Admins and developers only; the assistant finds them with the
 * `find_verified_queries` tool, which every user has.
 */

const callerOf = (req: Request): VerifiedQueryCaller => {
  const userId = Number(req.auth?.userId);
  if (!Number.isFinite(userId) || userId <= 0) throw new HttpError(401, 'Missing authenticated actor.');
  return { userId, principal: toFunctionDocAccessPrincipal(req) };
};

const idOf = (req: Request): number => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'id must be a positive integer.');
  return id;
};

const onHttpError = {
  onError: (error: unknown, _req: Request, res: Response) => {
    if (isHttpError(error)) {
      res.status(error.statusCode).json({ success: false, error: error.message });
      return true;
    }
    return false;
  },
};

export const mountVerifiedQueriesRoutes = (
  app: Express,
  deps: { service?: () => VerifiedQueriesService } = {},
): void => {
  const service = deps.service ?? getVerifiedQueriesService;
  const router = Router();

  router.get('/', asyncHandler(async (req: Request, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const items = await service().list(callerOf(req), search);
    res.json({ success: true, items, totalCount: items.length });
  }, 'Failed to load verified queries.', onHttpError));

  router.post('/', asyncHandler(async (req: Request, res: Response) => {
    const parsed = saveVerifiedQueryInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid verified query.');
    const item = await service().save(parsed.data, callerOf(req));
    res.status(201).json({ success: true, item });
  }, 'Failed to save the verified query.', onHttpError));

  router.patch('/:id', asyncHandler(async (req: Request, res: Response) => {
    const id = idOf(req);
    const body = { ...(req.body ?? {}) } as Record<string, unknown>;
    delete body.id;
    const parsed = updateVerifiedQueryInputSchema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid verified query.');
    const item = await service().update(id, parsed.data, callerOf(req));
    res.json({ success: true, item });
  }, 'Failed to update the verified query.', onHttpError));

  router.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
    await service().remove(idOf(req), callerOf(req));
    res.json({ success: true });
  }, 'Failed to delete the verified query.', onHttpError));

  app.use('/api/verified-queries', requireAuth, requireAdminOrDeveloper, router);
};
