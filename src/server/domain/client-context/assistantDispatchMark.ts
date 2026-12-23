import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import type { RunAttribution } from '../../../core/ai/agent/runAttribution';

/**
 * #31 Phase 1 — marks a request the assistant made in process (`inProcessDispatch`), so record
 * events and the call log can say "via the assistant" with the run and chat session.
 *
 * The mark is signed with a key that exists only in this process and is never sent out: a
 * browser or another server cannot set it, so it cannot fake or hide assistant attribution.
 */
export const ASSISTANT_DISPATCH_HEADER = 'x-appendo-endo';

const signingKey = randomBytes(32);

const sign = (payload: string): string => createHmac('sha256', signingKey).update(payload).digest('base64url');

export const signAssistantDispatchMark = (attribution: RunAttribution): string => {
  const payload = Buffer.from(JSON.stringify(attribution)).toString('base64url');
  return `${payload}.${sign(payload)}`;
};

const parseMark = (raw: string): RunAttribution | null => {
  const [payload, signature, extra] = raw.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<RunAttribution>;
    if (typeof parsed.runId !== 'string' || !parsed.runId) return null;
    return {
      runId: parsed.runId,
      ...(typeof parsed.chatSessionId === 'number' ? { chatSessionId: parsed.chatSessionId } : {}),
      ...(typeof parsed.grantId === 'string' && parsed.grantId ? { grantId: parsed.grantId } : {}),
      ...(typeof parsed.mcpClientId === 'string' && parsed.mcpClientId ? { mcpClientId: parsed.mcpClientId } : {}),
    };
  } catch {
    return null;
  }
};

/** The verified run attribution of an assistant request; null for every other request. */
export const readAssistantDispatchMark = (req: Pick<Request, 'headers'>): RunAttribution | null => {
  const value = req.headers[ASSISTANT_DISPATCH_HEADER];
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' && raw ? parseMark(raw) : null;
};
