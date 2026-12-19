import { createHash } from 'node:crypto';

import type { App } from 'firebase-admin/app';
import type { Messaging } from 'firebase-admin/messaging';

import { readPushServiceAccountJson } from './messagingSettings';

const clients = new Map<string, { fingerprint: string; app: App; messaging: Messaging }>();

/**
 * FCM client of one PUSH channel (its service account is in the credential vault, owner id = the
 * channel key). A changed service account starts a new Firebase app; null when none is saved.
 */
export const getFirebaseMessagingClient = async (channelKey: string): Promise<Messaging | null> => {
  const raw = await readPushServiceAccountJson(channelKey);
  if (!raw) return null;
  const fingerprint = createHash('sha256').update(raw).digest('hex');
  const current = clients.get(channelKey);
  if (current?.fingerprint === fingerprint) {
    return current.messaging;
  }

  const { initializeApp, cert, deleteApp, getApps } = await import('firebase-admin/app');
  const { getMessaging } = await import('firebase-admin/messaging');
  if (current) {
    clients.delete(channelKey);
    await deleteApp(current.app).catch(() => undefined);
  }
  const name = `appendo-messaging-${channelKey}-${fingerprint.slice(0, 12)}`;
  const app = getApps().find((existing) => existing.name === name)
    ?? initializeApp({ credential: cert(JSON.parse(raw) as Record<string, string>) }, name);
  const created = { fingerprint, app, messaging: getMessaging(app) };
  clients.set(channelKey, created);
  return created.messaging;
};
