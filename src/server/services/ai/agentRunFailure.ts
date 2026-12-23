import type { AgentRunFailure, AgentRunFailureCode, AgentRunStatusName } from '../../../shared/api/contracts/ai/agentRunView';
import { AGENT_STOPPED_MESSAGE } from './agentStopGate';
import { DELEGATED_GRANT_REFUSAL_MESSAGES } from './delegatedGrants.service';

/**
 * #203 — the cause of a failed run for an admin, read from the text the run ended with, so runs
 * from before this view have one too. Order matters: the first that matches names the cause.
 */
const CAUSES: ReadonlyArray<readonly [AgentRunFailureCode, RegExp]> = [
  ['timeout', /^The run took longer than \d/],
  ['step_limit', /^The run was cut at its limit of steps/],
  ['nothing_ran', /^The run ended without doing its work/],
  ['change_failed', /^The run ended after a change that did not go through/],
  ['ai_disabled', /^AI is disabled in platform settings/],
  ['model_missing', /^AI model "[^"]*" (is not configured|was not found)|does not support chat/],
  ['budget_spent', /^The AI budget for this period is spent/],
  ['model_auth', /HTTP 40[13]\b|api[ _-]?key|unauthori[sz]ed|authentication/i],
  ['model_quota', /HTTP 402\b|insufficient[ _](quota|credit|balance)|exceeded your current quota|billing/i],
  ['model_busy', /HTTP (429|529)\b|rate[ _-]?limit|too many requests|overloaded/i],
  ['model_unreachable', /HTTP (408|504)\b|fetch failed|cannot connect|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|socket hang up|timed? ?out/i],
  ['model_rejected', /HTTP 4\d\d\b|context (length|window)|maximum context/i],
  ['model_error', /HTTP 5\d\d\b|^All providers failed/i],
];

const PERMISSION_MESSAGES = new Set<string>(Object.values(DELEGATED_GRANT_REFUSAL_MESSAGES));

const DETAIL_MAX_CHARS = 300;
const GAP = '\u2026';

/**
 * Takes out of an error text whatever could be someone's data or a secret: quoted text, addresses,
 * long numbers and keys, and every word that is not plain English. What is left names the technical cause.
 */
export const cleanErrorText = (text: string): string => (
  text
    .slice(0, 4_000)
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)(?:[^\s/@]*@)?([^\s/?#"'<>]+)[^\s"'<>]*/gi, '$1$2')
    .replace(/"[^"]*"?|`[^`]*`?|«[^»]*»?|“[^”]*”?|(?<![A-Za-z])'[^']*'/g, GAP)
    .replace(/\S+@\S+/g, GAP)
    .replace(/\b(bearer|basic)\s+\S+/gi, `$1 ${GAP}`)
    .replace(/\b(?:sk|pk|key|tok|ghp|xox[a-z])[-_][\w*.-]+/gi, GAP)
    .replace(/\+?\d[\d\s().-]{4,}\d/g, GAP)
    .replace(/\b(?=\w*\d)[\w-]{20,}\b/g, GAP)
    .replace(/[^\x20-\x7E\u2026]+/g, GAP)
    .replace(/\u2026(?:[\s,.:;-]*\u2026)+/g, GAP)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, DETAIL_MAX_CHARS)
);

export const describeAgentRunFailure = (run: { status: AgentRunStatusName; error: string | null }): AgentRunFailure | null => {
  if (run.status === 'interrupted') return { code: 'interrupted', detail: null };
  const text = run.error?.trim() ?? '';
  if (text.startsWith(AGENT_STOPPED_MESSAGE)) return { code: 'admin_stopped', detail: null };
  if (run.status !== 'failed') return null;
  if (PERMISSION_MESSAGES.has(text)) return { code: 'permission', detail: text };
  const code = CAUSES.find(([, pattern]) => pattern.test(text))?.[0] ?? 'other';
  // Our own sentence, whose quoted name is a model of the settings.
  return { code, detail: (code === 'model_missing' ? text.slice(0, DETAIL_MAX_CHARS) : cleanErrorText(text)) || null };
};
