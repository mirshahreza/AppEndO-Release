import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import {
  parseMessagingChannelInput,
  parseMessagingChannelKey,
} from '../../shared/api/contracts/messaging/normalizers';
import { MESSAGING_CHANNEL_KINDS } from '../../shared/api/contracts/messaging/constants';
import type {
  MessagingChannelKind,
  MessagingDefaultsUpdate,
  MessagingTestTarget,
} from '../../shared/api/contracts/messaging/types';
import {
  MessagingSettingsError,
  createMessagingChannel,
  deleteMessagingChannel,
  findMessagingChannel,
  getMessagingSettingsView,
  otherMessagingChannelNames,
  updateMessagingChannel,
  updateMessagingDefaults,
} from '../services/messaging/messagingSettings';
import { sendMessagingTest } from '../services/messaging/messagingChannels.service';

const actorOf = (req: Request): number | null => (typeof req.auth?.userId === 'number' ? req.auth.userId : null);

const sendError = (res: Response, error: unknown): boolean => {
  if (error instanceof MessagingSettingsError) {
    res.status(error.status).json({ success: false, error: error.message, code: error.code });
    return true;
  }
  return false;
};

const optionalString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

const parseTestTarget = (raw: unknown): MessagingTestTarget | null => {
  const record = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  if (record.userId !== undefined) {
    const userId = Number(record.userId);
    return Number.isInteger(userId) && userId > 0 ? { userId } : null;
  }
  for (const key of ['mobile', 'email', 'topic'] as const) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return { [key]: value.trim().slice(0, 320) } as MessagingTestTarget;
    }
  }
  return null;
};

/** Undefined keeps the routing; anything else must be `{ channelKey, prefixRoutes[] }`. */
const parseSmsRouting = (raw: unknown): MessagingDefaultsUpdate['sms'] => {
  if (raw === undefined) return undefined;
  const record = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const routes = Array.isArray(record.prefixRoutes) ? record.prefixRoutes : [];
  return {
    channelKey: typeof record.channelKey === 'string' ? record.channelKey : '',
    prefixRoutes: routes.map((item) => {
      const route = item && typeof item === 'object' ? item as Record<string, unknown> : {};
      return {
        prefix: typeof route.prefix === 'string' ? route.prefix : '',
        channelKey: typeof route.channelKey === 'string' ? route.channelKey : '',
      };
    }),
  };
};

/** `/channels/:kind/:key` → the channel's kind and key (kind case-insensitive). */
const channelOfParams = (req: Request): { kind: MessagingChannelKind; key: string } | null => {
  const kind = String(req.params.kind ?? '').toUpperCase();
  const key = String(req.params.key ?? '').toLowerCase();
  if (!(MESSAGING_CHANNEL_KINDS as readonly string[]).includes(kind)) return null;
  return { kind: kind as MessagingChannelKind, key };
};

/** #51 / #83 — Settings → Messaging channels (admins). */
export class MessagingSettingsController {
  get = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, settings: await getMessagingSettingsView() });
  }, 'Failed to load messaging settings.');

  put = asyncHandler(async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const update: MessagingDefaultsUpdate = {
      defaultEmail: optionalString(body.defaultEmail),
      defaultPush: optionalString(body.defaultPush),
      sms: parseSmsRouting(body.sms),
    };
    try {
      await updateMessagingDefaults(update, actorOf(req));
      res.json({ success: true, settings: await getMessagingSettingsView() });
    } catch (error) {
      if (!sendError(res, error)) throw error;
    }
  }, 'Failed to save messaging settings.');

  createChannel = asyncHandler(async (req: Request, res: Response) => {
    const parsed = parseMessagingChannelInput(req.body, otherMessagingChannelNames(null), null);
    if (!parsed.ok) {
      res.status(400).json({ success: false, error: parsed.error, code: 'CHANNEL_INVALID' });
      return;
    }
    try {
      const channel = await createMessagingChannel(parsed.input, actorOf(req));
      res.status(201).json({ success: true, channel });
    } catch (error) {
      if (!sendError(res, error)) throw error;
    }
  }, 'Failed to add the channel.');

  updateChannel = asyncHandler(async (req: Request, res: Response) => {
    const target = channelOfParams(req);
    if (!target || !findMessagingChannel(target.kind, target.key)) {
      res.status(404).json({ success: false, error: 'Channel not found.', code: 'CHANNEL_NOT_FOUND' });
      return;
    }
    const parsed = parseMessagingChannelInput(req.body, otherMessagingChannelNames(`${target.kind}:${target.key}`), target.kind);
    if (!parsed.ok) {
      res.status(400).json({ success: false, error: parsed.error, code: 'CHANNEL_INVALID' });
      return;
    }
    try {
      const channel = await updateMessagingChannel(target.kind, target.key, parsed.input, actorOf(req));
      res.json({ success: true, channel });
    } catch (error) {
      if (!sendError(res, error)) throw error;
    }
  }, 'Failed to save the channel.');

  deleteChannel = asyncHandler(async (req: Request, res: Response) => {
    const target = channelOfParams(req);
    if (!target) {
      res.status(404).json({ success: false, error: 'Channel not found.', code: 'CHANNEL_NOT_FOUND' });
      return;
    }
    try {
      await deleteMessagingChannel(target.kind, target.key, actorOf(req));
      res.json({ success: true });
    } catch (error) {
      if (!sendError(res, error)) throw error;
    }
  }, 'Failed to delete the channel.');

  test = asyncHandler(async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const channel = parseMessagingChannelKey(body.channel);
    if (!channel) {
      res.status(400).json({ success: false, error: 'Unknown channel.', code: 'INVALID_CHANNEL' });
      return;
    }
    const target = parseTestTarget(body.to);
    if (!target) {
      res.status(400).json({ success: false, error: 'Give one target: userId, mobile, email or topic.', code: 'TEST_TARGET_REQUIRED' });
      return;
    }
    const title = (optionalString(body.title) ?? '').trim().slice(0, 200) || 'Test message';
    const text = (optionalString(body.body) ?? '').trim().slice(0, 1000) || 'This is a test message from AppEndO.';
    try {
      const result = await sendMessagingTest({ channel, target, title, body: text, actorId: actorOf(req) });
      res.json({ success: true, result });
    } catch (error) {
      if (!sendError(res, error)) throw error;
    }
  }, 'Failed to send the test message.');
}
