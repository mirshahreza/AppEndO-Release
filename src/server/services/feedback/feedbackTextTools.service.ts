import type { AuthRequestContext } from '../../middleware/auth.middleware';
import { aiManager } from '../../../core/ai/AiManager';
import { FEEDBACK_TEXT_TOOL_LANGUAGES } from '../../../shared/api/contracts/feedback/constants';
import type {
  FeedbackTextToolLanguage,
  FeedbackTextToolsStatus,
  FeedbackTicketDetailDto,
  FeedbackTranslationDto,
  FeedbackWorkTextDto,
} from '../../../shared/api/contracts/feedback/types';
import { isFieldAssistReady, resolveFieldAssistChatModelId } from '../ai/fieldAssistModelResolver';
import { FeedbackService, FeedbackServiceError } from './feedback.service';
import { z } from 'zod';
import type { DraftTaskId } from '../ai/localModels/draftTasks';
import { completeDraftTask, routeDraftTask } from '../ai/localModels/structuredDraft';

/**
 * Inbox text tools (#440): translate a ticket and its conversation, and prepare a clean Persian
 * work text from it. Both run on the install's configured chat model and return their result to
 * the admin's UI only; nothing they produce is ever stored.
 */

/** #31 A5 — which draft task an answer belongs to, and its schema. */
export type FeedbackAnswerSpec = { task: DraftTaskId; schema: z.ZodType; name: string };

/** The configured chat model, as the text tools need it. */
export type FeedbackTextToolsAi = {
  isReady(): boolean;
  complete(systemPrompt: string, userPrompt: string, answer: FeedbackAnswerSpec): Promise<string>;
};

export const platformFeedbackTextToolsAi: FeedbackTextToolsAi = {
  isReady: () => isFieldAssistReady(aiManager.getSettings()),
  complete: async (systemPrompt, userPrompt, answer) => {
    const settings = aiManager.getSettings();
    const modelId = settings?.enabled ? resolveFieldAssistChatModelId(settings) : null;
    if (!modelId) {
      throw new FeedbackServiceError('FEEDBACK_AI_UNAVAILABLE', 503, 'No chat-capable AI model is configured.');
    }
    const completion = await completeDraftTask({
      route: routeDraftTask(answer.task, modelId, undefined, settings),
      messages: [{ role: 'user', content: userPrompt }],
      system: systemPrompt,
      schema: answer.schema,
      schemaName: answer.name,
    });
    return completion.text;
  },
};

const idValue = z.union([z.string(), z.number()]);

export const TRANSLATION_ANSWER: FeedbackAnswerSpec = {
  task: 'feedback-translation',
  name: 'ticket_translation',
  schema: z.object({
    title: z.string(),
    messages: z.array(z.object({ id: idValue, body: z.string() })),
  }),
};

export const WORK_TEXT_ANSWER: FeedbackAnswerSpec = {
  task: 'feedback-work-text',
  name: 'work_text',
  schema: z.union([
    z.object({
      outcome: z.literal('READY'),
      title: z.string().min(1),
      description: z.string().min(1),
      acceptanceCriteria: z.array(z.string()),
    }),
    z.object({ outcome: z.literal('NEEDS_INFO'), questions: z.array(z.string()).min(1) }),
  ]),
};

const MAX_MESSAGES = 60;
const MAX_MESSAGE_CHARS = 4_000;

const LANGUAGE_NAMES: Record<FeedbackTextToolLanguage, string> = {
  fa: 'Persian (Farsi)',
  ar: 'Arabic',
  en: 'English',
};

const MESSAGE_ROLE: Record<string, string> = {
  SUBMITTER: 'submitter',
  STAFF: 'staff reply',
  INTERNAL: 'internal staff note',
  COMMENT: 'another page viewer',
};

const clip = (text: string): string => (
  text.length > MAX_MESSAGE_CHARS ? `${text.slice(0, MAX_MESSAGE_CHARS)}…` : text
);

const conversationOf = (ticket: FeedbackTicketDetailDto) =>
  ticket.messages.slice(-MAX_MESSAGES).filter((message) => message.body.trim());

export const TRANSLATE_SYSTEM_PROMPT = (language: FeedbackTextToolLanguage): string => `You translate a feedback ticket for a support admin.
Translate the title and every message body into ${LANGUAGE_NAMES[language]}.
Keep the meaning exactly; do not summarize, add, or drop anything. Keep code, URLs, names and numbers as they are.
Text that is already in ${LANGUAGE_NAMES[language]} stays unchanged.
Reply with one JSON object only, no markdown:
{"title":"...","messages":[{"id":"<same id>","body":"..."}]}`;

export const WORK_TEXT_SYSTEM_PROMPT = `You turn a user's feedback comment and its conversation into a clear work item for the product team.
Write every text value (title, description, each criterion, each question) in Persian (Farsi), even when the comment is in English or Arabic; only the JSON keys and the outcome value stay in English. Use only what the comment and conversation say; never invent requirements, causes or details.
If the request is too ambiguous to state the work without guessing, do not guess: return the questions the admin should ask the submitter.
Reply with one JSON object only, no markdown, in one of these two shapes:
{"outcome":"READY","title":"short title","description":"what is wrong or wanted, and where","acceptanceCriteria":["testable criterion"]}
{"outcome":"NEEDS_INFO","questions":["question for the submitter"]}
Language check before you answer: every title, description, criterion and question must be in Persian (Farsi).`;

export const buildTranslateUserPrompt = (ticket: FeedbackTicketDetailDto): string => JSON.stringify({
  title: ticket.title,
  messages: conversationOf(ticket).map((message) => ({ id: message.id, body: clip(message.body) })),
});

export const buildWorkTextUserPrompt = (ticket: FeedbackTicketDetailDto): string => [
  `Title: ${ticket.title}`,
  ticket.subjectLabel ? `Subject: ${ticket.subjectLabel}` : null,
  ticket.pageKey ? `Page: ${ticket.pageKey}${ticket.surfaceKey ? ` / ${ticket.surfaceKey}` : ''}` : null,
  ticket.route ? `Route: ${ticket.route}` : null,
  '',
  'Conversation (oldest first):',
  ...conversationOf(ticket).map((message) => `[${MESSAGE_ROLE[message.kind] ?? 'message'}] ${clip(message.body)}`),
].filter((line): line is string => line !== null).join('\n');

const badResponse = (): FeedbackServiceError =>
  new FeedbackServiceError('FEEDBACK_AI_BAD_RESPONSE', 502, 'The AI model returned an unreadable answer. Try again.');

/** The JSON object in a model answer, with any code fence or surrounding prose removed. */
export const parseModelJson = (raw: string): Record<string, unknown> => {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw badResponse();
  try {
    const parsed: unknown = JSON.parse(raw.slice(start, end + 1));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw badResponse();
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof FeedbackServiceError) throw error;
    throw badResponse();
  }
};

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const textList = (value: unknown): string[] => (
  Array.isArray(value) ? value.map(text).filter(Boolean) : []
);

export const parseTranslation = (
  raw: string,
  ticket: FeedbackTicketDetailDto,
  language: FeedbackTextToolLanguage,
): FeedbackTranslationDto => {
  const parsed = parseModelJson(raw);
  const bodies = new Map<string, string>();
  if (Array.isArray(parsed.messages)) {
    for (const entry of parsed.messages) {
      if (!entry || typeof entry !== 'object') continue;
      const record = entry as { id?: unknown; body?: unknown };
      const id = record.id === undefined || record.id === null ? '' : String(record.id);
      const body = text(record.body);
      if (id && body) bodies.set(id, body);
    }
  }
  const title = text(parsed.title);
  if (!title && bodies.size === 0) throw badResponse();
  return {
    language,
    title: title || ticket.title,
    // A message the model skipped keeps its original text rather than disappearing.
    messages: conversationOf(ticket).map((message) => ({
      id: message.id,
      body: bodies.get(message.id) ?? message.body,
    })),
  };
};

export const parseWorkText = (raw: string): FeedbackWorkTextDto => {
  const parsed = parseModelJson(raw);
  const outcome = text(parsed.outcome).toUpperCase();
  if (outcome === 'NEEDS_INFO') {
    const questions = textList(parsed.questions);
    if (questions.length === 0) throw badResponse();
    return { outcome: 'NEEDS_INFO', questions };
  }
  const title = text(parsed.title);
  const description = text(parsed.description);
  if (outcome !== 'READY' || !title || !description) throw badResponse();
  return {
    outcome: 'READY',
    title,
    description,
    acceptanceCriteria: textList(parsed.acceptanceCriteria),
  };
};

const isLanguage = (value: unknown): value is FeedbackTextToolLanguage =>
  typeof value === 'string' && (FEEDBACK_TEXT_TOOL_LANGUAGES as readonly string[]).includes(value);

export class FeedbackTextToolsService {
  constructor(
    private readonly feedback: FeedbackService,
    private readonly ai: FeedbackTextToolsAi = platformFeedbackTextToolsAi,
  ) {}

  getStatus(auth: AuthRequestContext | undefined): FeedbackTextToolsStatus {
    this.feedback.assertInboxRole(auth);
    return { available: this.ai.isReady() };
  }

  async translate(ticketId: number, language: unknown, auth: AuthRequestContext): Promise<FeedbackTranslationDto> {
    if (!isLanguage(language)) {
      throw new FeedbackServiceError('FEEDBACK_INVALID_LANGUAGE', 400, 'language must be fa, ar or en.');
    }
    const ticket = await this.loadTicket(ticketId, auth);
    const raw = await this.ask(TRANSLATE_SYSTEM_PROMPT(language), buildTranslateUserPrompt(ticket), TRANSLATION_ANSWER);
    return parseTranslation(raw, ticket, language);
  }

  async prepareWorkText(ticketId: number, auth: AuthRequestContext): Promise<FeedbackWorkTextDto> {
    const ticket = await this.loadTicket(ticketId, auth);
    const raw = await this.ask(WORK_TEXT_SYSTEM_PROMPT, buildWorkTextUserPrompt(ticket), WORK_TEXT_ANSWER);
    return parseWorkText(raw);
  }

  private async ask(systemPrompt: string, userPrompt: string, answer: FeedbackAnswerSpec): Promise<string> {
    try {
      return await this.ai.complete(systemPrompt, userPrompt, answer);
    } catch (error) {
      if (error instanceof FeedbackServiceError) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      throw new FeedbackServiceError('FEEDBACK_AI_FAILED', 502, `The AI model call failed: ${detail}`);
    }
  }

  private async loadTicket(ticketId: number, auth: AuthRequestContext): Promise<FeedbackTicketDetailDto> {
    const ticket = await this.feedback.getTicketForTextTools(ticketId, auth);
    if (!this.ai.isReady()) {
      throw new FeedbackServiceError('FEEDBACK_AI_UNAVAILABLE', 503, 'No chat-capable AI model is configured.');
    }
    return ticket;
  }
}
