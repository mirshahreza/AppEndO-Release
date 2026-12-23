import { ASK_CLARIFYING_QUESTION_TOOL_NAME } from '../../../core/ai/tools/native/askClarifyingQuestion';
import { OFFER_FORM_TOOL_NAME } from '../ai/mcp/builtin/apiCatalogTools';
import { PROPOSE_BACKGROUND_TASK_TOOL_NAME } from '../ai/mcp/builtin/backgroundTaskTools';

/** Tools that only make sense with the user in front of the chat: a background run does not get them. */
export const CHAT_ONLY_TOOL_NAMES = [
  PROPOSE_BACKGROUND_TASK_TOOL_NAME,
  OFFER_FORM_TOOL_NAME,
  ASK_CLARIFYING_QUESTION_TOOL_NAME,
] as const;

/**
 * #203 — found with a real model: the words of a planned job ("every Saturday at nine, send me ...")
 * read like a request to plan it, and "ask me first" like a question to write down. Both runs ended
 * as done with nothing done.
 */
const BACKGROUND_RUN_RULES = [
  '## Background run',
  'You work without the user: nobody reads along and nobody answers. The user already allowed this job and it is due now.',
  '- Do the job now, once. Words such as "every Saturday at nine" say when it runs, and that is already arranged: do not plan, schedule or announce it.',
  '- When a change needs the user\'s approval, or the job says to ask first, call run_operation for the change. The platform then asks the user and goes on after the answer. Never ask in your text.',
  '- End with the result itself: the values you read and what you changed. When something could not be done, say that plainly. End without a question or an offer.',
];

/** The rules for one run. The title is the user's own, so it shows their language. */
export const backgroundRunRules = (title?: string): string => [
  ...BACKGROUND_RUN_RULES,
  ...(title?.trim() ? [`- Write the result, and every text you save, in the language of this title: ${JSON.stringify(title.trim())}.`] : []),
].join('\n');

/**
 * Asked once before the run ends. A small model still ends with "what should the note say?": the
 * operations it was allowed and did not use, or only with an error, show it.
 */
export const unusedOperationsReminder = (allowed: readonly string[], used: ReadonlySet<string>): string | null => {
  const unused = allowed.filter((id) => !used.has(id));
  if (unused.length === 0) return null;
  return [
    `Not used, or not with success: ${unused.join(', ')}. Nobody can answer a question in your text.`,
    'If the job needs one of them, call run_operation with it now, with the values you read and texts you write yourself; for a change the platform asks the user.',
    'If the job does not need them, write your final result again, in the same form.',
  ].join(' ');
};
