import { apiFetch } from './authSession';
import type { MessagingChannelKey, MessagingChannelSendResult } from './contracts/messaging/types';

export type SendOperatorDirectMessagePayload = {
  userId: number;
  title: string;
  body: string;
  href?: string | null;
  channels: MessagingChannelKey[];
};

export const operatorDirectMessageApi = {
  /** Sends on every chosen channel; resolves with one result per channel. */
  async send(payload: SendOperatorDirectMessagePayload): Promise<MessagingChannelSendResult[]> {
    const response = await apiFetch('/api/user-message-dispatches/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => null)) as { error?: string; results?: MessagingChannelSendResult[] } | null;
    if (!response.ok) {
      throw new Error(data?.error?.trim() || 'Send failed.');
    }
    return data?.results ?? [];
  },
};
