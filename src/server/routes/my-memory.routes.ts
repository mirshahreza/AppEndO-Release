import { Router, type Express, type Request, type Response } from 'express';
import {
  addUserMemoryInputSchema,
  USER_MEMORY_MAX_ITEMS,
  type UserMemoryErrorCode,
} from '../../shared/api/contracts/ai/userMemory';
import { HttpError, isHttpError } from '../errors/HttpError';
import { requireAuth } from '../middleware/auth.middleware';
import { getUserMemoryService, type UserMemoryService } from '../services/ai/userMemory.service';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * #31 decision 22 — My assistant memory: the signed-in user's own memories, for every signed-in
 * user. Every route acts on the caller only; no route takes a user id. Mounted before
 * `mountAiRoutes`.
 */

const STATUS_OF: Record<UserMemoryErrorCode, number> = {
  secret: 400,
  personal: 400,
  invalid: 400,
  ambiguous: 400,
  limit: 409,
  not_found: 404,
};

const callerId = (req: Request): number => {
  const userId = Number(req.auth?.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw new HttpError(401, 'Missing authenticated actor.');
  return userId;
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

export const mountMyMemoryRoutes = (
  app: Express,
  deps: { service?: () => UserMemoryService } = {},
): void => {
  const service = deps.service ?? getUserMemoryService;
  const router = Router();

  router.get('/', asyncHandler(async (req: Request, res: Response) => {
    const items = await service().list(callerId(req));
    res.json({ success: true, items, totalCount: items.length, limit: USER_MEMORY_MAX_ITEMS });
  }, 'Failed to load your assistant memory.', onHttpError));

  router.post('/', asyncHandler(async (req: Request, res: Response) => {
    const parsed = addUserMemoryInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ success: false, code: 'invalid', error: parsed.error.issues[0]?.message ?? 'Invalid memory.' });
      return;
    }
    const result = await service().remember(callerId(req), parsed.data.text, 'user');
    if (!result.ok) {
      res.status(STATUS_OF[result.code]).json({ success: false, code: result.code, error: result.message });
      return;
    }
    res.status(result.created ? 201 : 200).json({ success: true, item: result.item, created: result.created });
  }, 'Failed to save the memory.', onHttpError));

  router.delete('/', asyncHandler(async (req: Request, res: Response) => {
    const deletedCount = await service().forgetAll(callerId(req));
    res.json({ success: true, deletedCount });
  }, 'Failed to delete your assistant memory.', onHttpError));

  router.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
    const result = await service().forget(callerId(req), { id: idOf(req) });
    if (!result.ok) {
      res.status(STATUS_OF[result.code]).json({ success: false, code: result.code, error: result.message });
      return;
    }
    res.json({ success: true });
  }, 'Failed to delete the memory.', onHttpError));

  app.use('/api/ai/my-memory', requireAuth, router);
};
