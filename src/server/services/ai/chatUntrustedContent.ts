import { currentRunAttribution } from '../../../core/ai/agent/runAttribution';
import { noteUntrustedContent, runWithUntrustedContentGuard, untrustedContentSources } from '../../../core/ai/agent/untrustedContent';
import {
  addChatSessionUntrustedSources,
  isCleanChatSession,
  listChatSessionUntrustedSources,
} from '../../domain/ai/chatHistoryRepository';

/**
 * #327 P3 — what a chat has read from outside follows the chat: into its next message, into the
 * background work started from it, and back from that work's answer.
 */

/** Runs one turn or background task of a chat: it starts with what the chat knows, and the chat keeps what it reads. */
export const withChatUntrustedContent = async <T>(
  sessionId: number | undefined,
  userId: number,
  run: () => Promise<T>,
): Promise<T> => {
  if (!sessionId) return run();
  const known = await listChatSessionUntrustedSources(sessionId, userId);
  return runWithUntrustedContentGuard(async () => {
    known.forEach(noteUntrustedContent);
    try {
      return await run();
    } finally {
      const sources = untrustedContentSources();
      if (sources.length > known.length) await addChatSessionUntrustedSources(sessionId, userId, sources);
    }
  });
};

/** Saves it now: the user may start work from a card before the turn that showed the card has ended. */
export const saveChatUntrustedContentNow = async (userId: number | undefined): Promise<void> => {
  const sessionId = currentRunAttribution()?.chatSessionId;
  const sources = untrustedContentSources();
  if (sessionId && userId && sources.length > 0) await addChatSessionUntrustedSources(sessionId, userId, sources);
};

/** Whether work proposed in this chat may carry instructions from outside. A chat the server cannot check counts as one that may. */
export const mayCarryUntrustedContent = async (sessionId: number | undefined, userId: number): Promise<boolean> => (
  !sessionId || !(await isCleanChatSession(sessionId, userId))
);
