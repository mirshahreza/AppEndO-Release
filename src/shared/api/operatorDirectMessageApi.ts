import { apiFetch } from './authSession';
import type { OperatorDirectMessageChannel } from '../notifications/operatorDirectMessage';

export type SendOperatorDirectMessagePayload = {
  userId: number;
  title: string;
  body: string;
  href?: string | null;
  channels?: OperatorDirectMessageChannel[];
};

export const operatorDirectMessageApi = {
  async send(payload: SendOperatorDirectMessagePayload): Promise<void> {
    const response = await apiFetch('/api/user-message-dispatches/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(data?.error?.trim() || 'Send failed.');
    }
  },
};