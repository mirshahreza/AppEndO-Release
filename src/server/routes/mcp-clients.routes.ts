import { Router, type Express, type Request, type Response } from 'express';
import { readAssistantDispatchMark } from '../domain/client-context/assistantDispatchMark';
import { HttpError, isHttpError } from '../errors/HttpError';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { closeInboundMcpSessionsOf } from '../services/ai/mcp/inbound/mcpInboundHost.service';
import {
  createOwnMcpClient,
  listMcpClientsForAdmin,
  listOwnMcpClients,
  mayUserConnectPrograms,
  revokeMcpClientAsAdmin,
  revokeOwnMcpClient,
} from '../services/ai/mcpClients.service';
import { asyncHandler } from '../utils/asyncHandler';
import { toFunctionDocAccessPrincipal } from '../utils/functionDocAccess';

/**
 * #203 — keys of outside programs (inbound MCP). `/api/ai/my-mcp-clients`: the signed-in user's own:
 * list, make, end. Only a person makes one, for themself, and sees the key once; another user's key
 * is 404. `/api/ai/mcp-clients`: an admin sees all and ends any. Mounted before `mountAiRoutes`.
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

const positive = (value: unknown, fallback: number, max: number): number => {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number >= 1 ? Math.min(number, max) : fallback;
};

export const mountMcpClientsRoutes = (app: Express): void => {
  const own = Router();
  own.get('/', asyncHandler(async (req: Request, res: Response) => {
    const items = await listOwnMcpClients(callerId(req));
    res.json({ success: true, items, totalCount: items.length, mayConnect: mayUserConnectPrograms(toFunctionDocAccessPrincipal(req)) });
  }, 'Failed to load your programs.', onError));

  own.post('/', asyncHandler(async (req: Request, res: Response) => {
    if (readAssistantDispatchMark(req)) throw new HttpError(403, 'Only a person can make a key.');
    if (req.impersonatorId) throw new HttpError(403, 'A key cannot be made while you act as another user.');
    const made = await createOwnMcpClient(req.body, { ...toFunctionDocAccessPrincipal(req), userId: callerId(req) });
    res.status(201).json({ success: true, ...made });
  }, 'Failed to make the key.', onError));

  own.post('/:id/revoke', asyncHandler(async (req: Request, res: Response) => {
    const item = await revokeOwnMcpClient(String(req.params.id), callerId(req));
    closeInboundMcpSessionsOf(item.id);
    res.json({ success: true, item });
  }, 'Failed to end the key.', onError));

  const admin = Router();
  admin.get('/', asyncHandler(async (req: Request, res: Response) => {
    const page = positive(req.query.page, 1, 100_000);
    const pageSize = positive(req.query.pageSize, 50, 200);
    res.json({ success: true, ...(await listMcpClientsForAdmin(page, pageSize)), page, pageSize });
  }, 'Failed to load the programs.', onError));
  admin.post('/:id/revoke', asyncHandler(async (req: Request, res: Response) => {
    const { id } = await revokeMcpClientAsAdmin(String(req.params.id), callerId(req));
    closeInboundMcpSessionsOf(id);
    res.json({ success: true });
  }, 'Failed to end the key.', onError));

  app.use('/api/ai/my-mcp-clients', requireAuth, own);
  app.use('/api/ai/mcp-clients', requireAuth, requireRole('ADMIN'), admin);
};
