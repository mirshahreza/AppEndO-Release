import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import {
  OperatorDirectMessageError,
  sendOperatorDirectMessage,
} from '../services/notifications/operatorDirectMessage.service';
import {
  getUserMessageDispatchById,
  listUserMessageDispatches,
} from '../services/notifications/userMessageDispatch.service';
import {
  listMessagingChannelOptions,
  loadMessagingContact,
} from '../services/messaging/messagingChannels.service';

/** MSGI-2 — self-scoped outbound message dispatch ledger (recipient only). */
export class UserMessageDispatchesController {
  list = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.auth!.userId;
    const channel = typeof req.query.channel === 'string' ? req.query.channel.trim() : undefined;
    const deliveryStatus = typeof req.query.deliveryStatus === 'string' ? req.query.deliveryStatus.trim() : undefined;
    const eventType = typeof req.query.eventType === 'string' ? req.query.eventType.trim() : undefined;
    const skip = req.query.skip !== undefined ? Number(req.query.skip) : 0;
    const take = req.query.take !== undefined ? Number(req.query.take) : 20;
    const items = await listUserMessageDispatches(userId, {
      channel: channel || undefined,
      deliveryStatus: deliveryStatus || undefined,
      eventType: eventType || undefined,
      skip: Number.isFinite(skip) ? skip : 0,
      take: Number.isFinite(take) ? take : 20,
    });
    res.json({ success: true, items });
  }, 'Failed to list message dispatches.');

  getById = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.auth!.userId;
    const dispatchId = Number(req.params.dispatchId);
    if (!Number.isInteger(dispatchId) || dispatchId <= 0) {
      res.status(400).json({ success: false, error: 'Invalid dispatch id.' });
      return;
    }
    const item = await getUserMessageDispatchById(userId, dispatchId);
    if (!item) {
      res.status(404).json({ success: false, error: 'Message dispatch not found.' });
      return;
    }
    res.json({ success: true, item });
  }, 'Failed to load message dispatch.');

  /** #51 — channels switched on in Settings, each with whether it can reach the recipient (admins). */
  channels = asyncHandler(async (req: Request, res: Response) => {
    const raw = req.query.recipientUserId;
    if (raw === undefined || raw === '') {
      res.json({ success: true, channels: await listMessagingChannelOptions(null) });
      return;
    }
    const recipientUserId = Number(raw);
    if (!Number.isInteger(recipientUserId) || recipientUserId <= 0) {
      res.status(400).json({ success: false, error: 'Invalid recipient user id.' });
      return;
    }
    const contact = await loadMessagingContact(recipientUserId);
    if (!contact) {
      res.status(404).json({ success: false, error: 'Recipient not found.' });
      return;
    }
    res.json({
      success: true,
      channels: await listMessagingChannelOptions(contact),
      recipient: { username: contact.username, email: contact.email, mobile: contact.mobile },
    });
  }, 'Failed to list message channels.');

  send = asyncHandler(async (req: Request, res: Response) => {
    const senderUserId = req.auth!.userId;
    const rawUserId = req.body?.userId;
    const userId = typeof rawUserId === 'number' ? rawUserId : Number(rawUserId);
    const title = typeof req.body?.title === 'string' ? req.body.title : '';
    const body = typeof req.body?.body === 'string' ? req.body.body : '';
    const href = req.body?.href === null || typeof req.body?.href === 'string' ? req.body.href : undefined;
    const channels = req.body?.channels;
    try {
      const results = await sendOperatorDirectMessage({
        recipientUserId: userId,
        title,
        body,
        href,
        senderUserId,
        channels,
      });
      res.status(201).json({ success: true, results });
    } catch (error) {
      if (error instanceof OperatorDirectMessageError) {
        res.status(error.status).json({ success: false, error: error.message, code: error.code });
        return;
      }
      throw error;
    }
  }, 'Failed to send operator message.');
}
