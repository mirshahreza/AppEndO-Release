import { createHash } from 'node:crypto';
import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { publishUserEvent } from './userEvents';

export type PackageUserEvent = {
  /** An event the package declares in `capabilities.agent_events`. */
  eventId: string;
  /** The one user it happened to; only their own work hears it. */
  userId: number;
  /** What it happened to, such as the invoice id: the same key is the same event and counts once. */
  key: string;
  title: string;
  body: string;
};

/**
 * #203 — a package tells the platform that something happened to a user, so work that user left to
 * the assistant can start. It sends no notification. Server modules import this file from the host;
 * workflows use the action `integration.user-event-publish`.
 */
export const publishPackageUserEvent = (event: PackageUserEvent): void => {
  if (!agentRegistry.getEvent(event.eventId)) throw new Error(`Event "${event.eventId}" is not declared by an installed package.`);
  if (!Number.isInteger(event.userId) || event.userId <= 0) throw new Error('userId is required: an event happens to one user.');
  if (!event.key.trim()) throw new Error('key is required: it tells one event from the next.');
  const id = createHash('sha256').update(JSON.stringify([event.eventId, event.userId, event.key])).digest('hex');
  publishUserEvent({ id: `package:${id}`, userId: event.userId, type: event.eventId, title: event.title, body: event.body });
};
