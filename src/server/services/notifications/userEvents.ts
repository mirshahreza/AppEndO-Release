import { logger } from '../../../core/logging/Logger';

/**
 * #203 — something that happened to one user, as the notification layer knows it: a source for work
 * that waits for an event. The user is always the recipient, so nobody learns of another's events.
 */
export type UserEvent = {
  /** Same id, same event: a listener acts on it once. */
  id: string;
  userId: number;
  type: string;
  title: string;
  body: string;
};

type UserEventListener = (event: UserEvent) => Promise<void>;
let listener: UserEventListener | null = null;

/** One listener per process: the scheduled actions. */
export const setUserEventListener = (next: UserEventListener | null): void => {
  listener = next;
};

/** Never throws and does not wait: an event listener must not delay or break a notification. */
export const publishUserEvent = (event: UserEvent): void => {
  void listener?.(event).catch((error: unknown) => {
    logger.warn('UserEvents', 'An event was not handled', { type: event.type, error });
  });
};
