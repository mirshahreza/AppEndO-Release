import { Router, type Express, type Request, type Response } from 'express';
import { HttpError, isHttpError } from '../errors/HttpError';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { listAgentCatalog, saveAgentOverride } from '../services/ai/agentOverrides.service';
import { liftAgentStop, listAgentStops, stopAgents } from '../services/ai/agentStops.service';
import { listAgentRunsForAdmin, readAgentRunForAdmin } from '../services/ai/agentRunView.service';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * #242 — Settings → AI Models → Agents (admins): `GET /api/ai/agents` lists the agents and skills
 * with the admin's settings; `PUT /api/ai/agents/settings` saves the settings of one of them.
 * #203 — `/stops`: the emergency stop. `GET` lists what is stopped now, `POST` stops, `DELETE /:id` lifts.
 * `/runs`: the runs for an admin, without anything that was asked or answered; `/runs/:runId`: its steps.
 * Mounted before `mountAiRoutes`, whose `/api/ai` routers would otherwise answer these paths.
 */

const onError = {
  onError: (error: unknown, _req: Request, res: Response) => {
    if (!isHttpError(error)) return false;
    res.status(error.statusCode).json({ success: false, error: error.message });
    return true;
  },
};

const actorId = (req: Request): number => {
  const userId = Number(req.auth?.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw new HttpError(401, 'Missing authenticated actor.');
  return userId;
};

export const mountAiAgentsRoutes = (app: Express): void => {
  const router = Router();
  router.get('/', asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, items: await listAgentCatalog() });
  }, 'Failed to load the agents.', onError));
  router.put('/settings', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, settings: await saveAgentOverride(req.body, actorId(req)) });
  }, 'Failed to save the agent settings.', onError));
  router.get('/stops', asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, ...(await listAgentStops()) });
  }, 'Failed to load the stops.', onError));
  router.post('/stops', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, item: await stopAgents(req.body, actorId(req)) });
  }, 'Failed to stop the assistant.', onError));
  router.delete('/stops/:id', asyncHandler(async (req: Request, res: Response) => {
    await liftAgentStop(String(req.params.id), actorId(req));
    res.json({ success: true });
  }, 'Failed to lift the stop.', onError));
  router.get('/runs', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, ...(await listAgentRunsForAdmin(req.query)) });
  }, 'Failed to load the runs.', onError));
  router.get('/runs/:runId', asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, item: await readAgentRunForAdmin(String(req.params.runId)) });
  }, 'Failed to load the run.', onError));
  app.use('/api/ai/agents', requireAuth, requireRole('ADMIN'), router);
};
