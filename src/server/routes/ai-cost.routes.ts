import { Router, type Express, type Request, type Response } from 'express';
import { AiValidationError } from '../../shared/api/contracts/ai/errors';
import { HttpError, isHttpError } from '../errors/HttpError';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { createAiCostService, type AiCostService } from '../services/ai/aiCost.service';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * #31 decision 28 — run cost and budgets:
 * - `GET /api/ai/cost` — the cost dashboard (admins): totals for a date range, by user, role,
 *   model and kind of work, and the runs that cost the most;
 * - `GET|PUT /api/ai/budgets` — the budget rules of Settings → AI (admins);
 * - `GET /api/ai/my-usage` — the caller's own usage and budgets (every signed-in user).
 * Mounted before `mountAiRoutes`, whose `/api/ai` routers would otherwise answer these paths.
 */

const callerId = (req: Request): number => {
  const userId = Number(req.auth?.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw new HttpError(401, 'Missing authenticated actor.');
  return userId;
};

const onError = {
  onError: (error: unknown, _req: Request, res: Response) => {
    if (error instanceof AiValidationError) {
      res.status(400).json({ success: false, error: error.message });
      return true;
    }
    if (isHttpError(error)) {
      res.status(error.statusCode).json({ success: false, error: error.message });
      return true;
    }
    return false;
  },
};

const rangeOf = (req: Request) => ({ from: req.query.from, to: req.query.to });

export const mountAiCostRoutes = (
  app: Express,
  deps: { settingsPath: string; service?: () => AiCostService },
): void => {
  let fallback: AiCostService | undefined;
  const service = deps.service ?? (() => {
    fallback ??= createAiCostService();
    return fallback;
  });
  const adminOnly = requireRole('ADMIN');

  const mine = Router();
  mine.get('/', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, usage: await service().myUsage(callerId(req), rangeOf(req)) });
  }, 'Failed to load your AI usage.', onError));
  app.use('/api/ai/my-usage', requireAuth, mine);

  const cost = Router();
  cost.get('/', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, summary: await service().summary(rangeOf(req)) });
  }, 'Failed to load the AI cost.', onError));
  app.use('/api/ai/cost', requireAuth, adminOnly, cost);

  const budgets = Router();
  budgets.get('/', asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, rules: service().listBudgets(deps.settingsPath) });
  }, 'Failed to load the AI budgets.', onError));
  budgets.put('/', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, rules: await service().replaceBudgets(deps.settingsPath, req.body ?? {}) });
  }, 'Failed to save the AI budgets.', onError));
  app.use('/api/ai/budgets', requireAuth, adminOnly, budgets);
};
