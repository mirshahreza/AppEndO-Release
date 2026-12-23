import { Router, type Express, type NextFunction, type Request, type Response } from 'express';
import { apiCatalogRepository } from '../domain/api-catalog/apiCatalogRepository';
import { readAssistantDispatchMark } from '../domain/client-context/assistantDispatchMark';
import { HttpError, isHttpError } from '../errors/HttpError';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import {
  listDelegatedGrantsForAdmin,
  listOwnDelegatedGrants,
  readOwnDelegatedGrant,
  renewOwnDelegatedGrant,
  revokeDelegatedGrantAsAdmin,
  revokeOwnDelegatedGrant,
  toMyGrant,
} from '../services/ai/delegatedGrants.service';
import { startGrantedTask } from '../services/ai/grantedTasks.service';
import { allowWorkflowStep, listWorkflowStepRequests, refuseWorkflowStep } from '../services/ai/workflowAgentSteps.service';
import { resolveOperationExecutor } from '../services/ai/mcp/builtin/apiCatalogTools';
import type { OperationExecutor } from '../services/api-catalog/operationExecutor';
import { asyncHandler } from '../utils/asyncHandler';
import { resolveRequestAssistantAudience } from '../utils/assistantAudience';
import { toFunctionDocAccessPrincipal } from '../utils/functionDocAccess';

/**
 * #243 — the signed-in user's own grants (`/api/ai/my-grants`): list, read, renew, revoke, and
 * start a background task from the card they confirmed. Another user's grant is 404. A run under a
 * grant reaches none of them, and only a person starts a task. `/api/ai/grants` is the admin's
 * side: whose and in what state, never the content, and revoke. Mounted before `mountAiRoutes`.
 */

const callerId = (req: Request): number => {
  const userId = Number(req.auth?.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw new HttpError(401, 'Missing authenticated actor.');
  return userId;
};

const onError = {
  onError: (error: unknown, _req: Request, res: Response) => {
    if (!isHttpError(error)) return false;
    res.status(error.statusCode).json({ success: false, error: error.message });
    return true;
  },
};

const refuseGrantedRun = (req: Request, res: Response, next: NextFunction): void => {
  if (readAssistantDispatchMark(req)?.grantId) {
    res.status(403).json({ success: false, error: 'A background run cannot use or change permissions.' });
    return;
  }
  next();
};

const positive = (value: unknown, fallback: number, max: number): number => {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number >= 1 ? Math.min(number, max) : fallback;
};

export const mountMyGrantsRoutes = (
  app: Express,
  deps: { executor?: () => Promise<Pick<OperationExecutor, 'visibleOperations'>> } = {},
): void => {
  const own = Router();
  own.get('/', asyncHandler(async (req: Request, res: Response) => {
    const [grants, overrides] = await Promise.all([listOwnDelegatedGrants(callerId(req)), apiCatalogRepository.listOverrides()]);
    res.json({ success: true, items: grants.map((grant) => toMyGrant(grant, overrides)), totalCount: grants.length });
  }, 'Failed to load your permissions.', onError));

  // #203 — workflows that ask this user for their permission. Only a person answers.
  own.get('/requests', asyncHandler(async (req: Request, res: Response) => {
    const items = await listWorkflowStepRequests(callerId(req), await (deps.executor ?? resolveOperationExecutor)());
    res.json({ success: true, items, totalCount: items.length });
  }, 'Failed to load the requests.', onError));

  own.post('/requests/:id/allow', asyncHandler(async (req: Request, res: Response) => {
    if (readAssistantDispatchMark(req)) throw new HttpError(403, 'Only a person can give this permission.');
    await allowWorkflowStep(String(req.params.id), callerId(req), await (deps.executor ?? resolveOperationExecutor)());
    res.json({ success: true });
  }, 'Failed to save your answer.', onError));

  own.post('/requests/:id/refuse', asyncHandler(async (req: Request, res: Response) => {
    if (readAssistantDispatchMark(req)) throw new HttpError(403, 'Only a person can answer this request.');
    await refuseWorkflowStep(String(req.params.id), callerId(req));
    res.json({ success: true });
  }, 'Failed to save your answer.', onError));

  own.get('/:id', asyncHandler(async (req: Request, res: Response) => {
    const grant = await readOwnDelegatedGrant(String(req.params.id), callerId(req));
    if (!grant) throw new HttpError(404, 'Grant not found.');
    res.json({ success: true, item: toMyGrant(grant, await apiCatalogRepository.listOverrides()) });
  }, 'Failed to load the permission.', onError));

  own.post('/', asyncHandler(async (req: Request, res: Response) => {
    if (readAssistantDispatchMark(req)) throw new HttpError(403, 'Only a person can give this permission.');
    const { grant, jobId, action } = await startGrantedTask(req.body, {
      userId: callerId(req),
      principal: toFunctionDocAccessPrincipal(req),
      audience: resolveRequestAssistantAudience(req),
    }, await (deps.executor ?? resolveOperationExecutor)());
    res.status(201).json({ success: true, item: toMyGrant(grant, await apiCatalogRepository.listOverrides()), ...(jobId ? { jobId } : {}), ...(action ? { action } : {}) });
  }, 'Failed to start the task.', onError));

  own.post('/:id/renew', asyncHandler(async (req: Request, res: Response) => {
    const days = (req.body as { days?: unknown } | undefined)?.days;
    const grant = await renewOwnDelegatedGrant(String(req.params.id), callerId(req), days === undefined ? undefined : Number(days), { byPerson: !readAssistantDispatchMark(req) });
    res.json({ success: true, item: toMyGrant(grant, await apiCatalogRepository.listOverrides()) });
  }, 'Failed to renew the permission.', onError));

  own.post('/:id/revoke', asyncHandler(async (req: Request, res: Response) => {
    const grant = await revokeOwnDelegatedGrant(String(req.params.id), callerId(req));
    res.json({ success: true, item: toMyGrant(grant, await apiCatalogRepository.listOverrides()) });
  }, 'Failed to end the permission.', onError));

  const admin = Router();
  admin.get('/', asyncHandler(async (req: Request, res: Response) => {
    const page = positive(req.query.page, 1, 100_000);
    const pageSize = positive(req.query.pageSize, 50, 200);
    res.json({ success: true, ...(await listDelegatedGrantsForAdmin(page, pageSize)), page, pageSize });
  }, 'Failed to load the permissions.', onError));
  admin.post('/:id/revoke', asyncHandler(async (req: Request, res: Response) => {
    await revokeDelegatedGrantAsAdmin(String(req.params.id), callerId(req));
    res.json({ success: true });
  }, 'Failed to end the permission.', onError));

  app.use('/api/ai/my-grants', requireAuth, refuseGrantedRun, own);
  app.use('/api/ai/grants', requireAuth, refuseGrantedRun, requireRole('ADMIN'), admin);
};
