import { Router, type Express, type Request, type Response } from 'express';
import { parseChatExportFormat, type ChatExportFormat } from '../../shared/api/contracts/ai/chatExport';
import { HttpError, isHttpError } from '../errors/HttpError';
import { requireAuth } from '../middleware/auth.middleware';
import { buildChatExport, renderChatExportMarkdown } from '../services/ai/chatExport.service';
import { purgeAllChatSessionsOfUser, purgeChatSessions } from '../services/ai/chatSessionPurge.service';
import { asyncHandler } from '../utils/asyncHandler';

/**
 * #31 decision 27 — a user deletes and exports their own chats, for every signed-in user. Every
 * route acts on the caller's chats only; another user's chat id answers 404. Mounted before
 * `mountAiRoutes`, which serves the rest of `/api/ai/chats` (list, create, read, update) to the caller.
 */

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

const formatOf = (req: Request): ChatExportFormat => {
  const format = parseChatExportFormat(req.query.format);
  if (!format) throw new HttpError(400, 'format must be json or md.');
  return format;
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

const sendExport = (
  res: Response,
  data: NonNullable<Awaited<ReturnType<typeof buildChatExport>>>,
  format: ChatExportFormat,
  baseName: string,
): void => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (format === 'md') {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.md"`);
    res.send(renderChatExportMarkdown(data));
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${baseName}.json"`);
  res.send(JSON.stringify(data, null, 2));
};

export const mountMyChatsRoutes = (app: Express): void => {
  const router = Router();

  router.get('/export', asyncHandler(async (req: Request, res: Response) => {
    const format = formatOf(req);
    const data = await buildChatExport(callerId(req));
    sendExport(res, data!, format, `chats-${new Date().toISOString().slice(0, 10)}`);
  }, 'Failed to export your chats.', onHttpError));

  router.get('/:id/export', asyncHandler(async (req: Request, res: Response) => {
    const format = formatOf(req);
    const id = idOf(req);
    const data = await buildChatExport(callerId(req), id);
    if (!data) throw new HttpError(404, 'Chat session was not found.');
    sendExport(res, data, format, `chat-${id}`);
  }, 'Failed to export the chat.', onHttpError));

  router.delete('/', asyncHandler(async (req: Request, res: Response) => {
    const result = await purgeAllChatSessionsOfUser(callerId(req));
    res.json({ success: true, deletedCount: result.deleted.length, skippedActiveCount: result.skippedActive.length });
  }, 'Failed to delete your chats.', onHttpError));

  router.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
    const userId = callerId(req);
    const result = await purgeChatSessions([idOf(req)], { ownerUserId: userId });
    if (result.skippedActive.length > 0) {
      throw new HttpError(409, 'A run in this chat is still going or waiting for your approval. Stop it first.');
    }
    if (result.deleted.length === 0) throw new HttpError(404, 'Chat session was not found.');
    res.json({ success: true });
  }, 'Failed to delete the chat.', onHttpError));

  app.use('/api/ai/chats', requireAuth, router);
};
