import type { AuthRequestContext } from '../../middleware/auth.middleware';
import { FEEDBACK_PRIORITIES } from '../../../shared/api/contracts/feedback/constants';
import type {
  FeedbackPriority,
  FeedbackSubjectOption,
  FeedbackTicketDetailDto,
  FeedbackTicketDto,
  FeedbackTriageDto,
} from '../../../shared/api/contracts/feedback/types';
import { FeedbackService, FeedbackServiceError } from './feedback.service';
import {
  buildWorkTextUserPrompt,
  parseModelJson,
  platformFeedbackTextToolsAi,
  type FeedbackAnswerSpec,
  type FeedbackTextToolsAi,
} from './feedbackTextTools.service';
import { z } from 'zod';

/**
 * AI help with Feedback triage (#443): for one ticket, suggest a Subject (its label) and a
 * priority, point out tickets it probably duplicates, and draft questions for NEEDS_INFO.
 * It runs on the same configured chat model as the Inbox text tools (#440). Everything it
 * returns is a suggestion shown to the admin; it stores nothing and changes no ticket. The admin
 * applies a suggestion, if at all, through the normal status change (`updateStatus`).
 */

const MAX_DUPLICATES = 5;
const MAX_QUESTIONS = 5;
const MAX_PREVIEW_CHARS = 300;

export const TRIAGE_SYSTEM_PROMPT = `You help a support admin triage one feedback ticket. You only suggest; the admin decides.
You get the ticket with its conversation, the Subjects it may have, the priorities, and other existing tickets.
Suggest:
- subjectId: one id from the Subjects list that fits the ticket better than its current Subject, or null when the current one fits.
- priority: one of the priorities, from how severe and how widespread the problem is.
- duplicates: existing tickets that ask for the same thing or report the same problem (not merely the same page). Use only ids from the list. Leave it empty when none clearly match.
- questions: what the admin should ask the submitter when the ticket is too vague to act on. Leave it empty when the ticket is clear. Write the questions in the language of the ticket.
Every reason is one short sentence. Never invent facts that are not in the ticket.
Reply with one JSON object only, no markdown:
{"subjectId":"<id or null>","subjectReason":"...","priority":"<priority>","priorityReason":"...","duplicates":[{"ticketId":"<id>","reason":"..."}],"questions":["..."]}`;

/** #31 A5 — the answer's schema (structured output and repair rounds). */
const triageIdValue = z.union([z.string(), z.number()]);
export const TRIAGE_ANSWER: FeedbackAnswerSpec = {
  task: 'feedback-triage',
  name: 'ticket_triage',
  schema: z.object({
    subjectId: z.union([triageIdValue, z.null()]),
    subjectReason: z.string().optional(),
    priority: z.string(),
    priorityReason: z.string().optional(),
    duplicates: z.array(z.object({ ticketId: triageIdValue, reason: z.string() })),
    questions: z.array(z.string()),
  }),
};

const clip = (text: string | null, max: number): string => {
  const value = (text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
};

export const buildTriageUserPrompt = (
  ticket: FeedbackTicketDetailDto,
  subjects: FeedbackSubjectOption[],
  candidates: FeedbackTicketDto[],
): string => [
  `Ticket #${ticket.id}`,
  `Current Subject: ${ticket.subjectId}${ticket.subjectLabel ? ` (${ticket.subjectLabel})` : ''}`,
  `Current priority: ${ticket.priority}`,
  `Status: ${ticket.status}`,
  buildWorkTextUserPrompt(ticket),
  '',
  'Subjects (id: label):',
  ...(subjects.length > 0 ? subjects.map((subject) => `- ${subject.id}: ${subject.label}`) : ['- (none)']),
  '',
  `Priorities: ${FEEDBACK_PRIORITIES.join(', ')}`,
  '',
  'Existing tickets (id | status | page | title | latest message):',
  ...(candidates.length > 0
    ? candidates.map((candidate) => [
      `- ${candidate.id}`,
      candidate.status,
      candidate.pageKey ?? '-',
      clip(candidate.title, 200),
      clip(candidate.lastMessagePreview, MAX_PREVIEW_CHARS) || '-',
    ].join(' | '))
    : ['- (none)']),
].join('\n');

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const idText = (value: unknown): string => {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return text(value).replace(/^#/, '');
};

/**
 * The model's answer, kept only where it points at something real: a Subject from the list, a
 * known priority, and candidate tickets that were offered. Anything else is dropped.
 */
export const parseTriage = (
  raw: string,
  ticket: FeedbackTicketDetailDto,
  subjects: FeedbackSubjectOption[],
  candidates: FeedbackTicketDto[],
): FeedbackTriageDto => {
  const parsed = parseModelJson(raw);

  const subjectId = idText(parsed.subjectId);
  const subjectOption = subjectId && subjectId !== ticket.subjectId
    ? subjects.find((subject) => subject.id === subjectId)
    : undefined;

  const priority = text(parsed.priority).toUpperCase();
  const knownPriority = (FEEDBACK_PRIORITIES as readonly string[]).includes(priority)
    ? priority as FeedbackPriority
    : null;

  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const duplicates: FeedbackTriageDto['duplicates'] = [];
  if (Array.isArray(parsed.duplicates)) {
    for (const entry of parsed.duplicates) {
      if (!entry || typeof entry !== 'object') continue;
      const record = entry as { ticketId?: unknown; reason?: unknown };
      const candidate = byId.get(idText(record.ticketId));
      if (!candidate || candidate.id === ticket.id || duplicates.some((item) => item.ticketId === candidate.id)) continue;
      duplicates.push({
        ticketId: candidate.id,
        title: candidate.title,
        status: candidate.status,
        reason: text(record.reason),
      });
      if (duplicates.length >= MAX_DUPLICATES) break;
    }
  }

  const questions = Array.isArray(parsed.questions)
    ? parsed.questions.map(text).filter(Boolean).slice(0, MAX_QUESTIONS)
    : [];

  return {
    subject: subjectOption
      ? { subjectId: subjectOption.id, label: subjectOption.label, reason: text(parsed.subjectReason) }
      : null,
    priority: knownPriority ? { priority: knownPriority, reason: text(parsed.priorityReason) } : null,
    duplicates,
    questions,
  };
};

export class FeedbackTriageService {
  constructor(
    private readonly feedback: FeedbackService,
    private readonly ai: FeedbackTextToolsAi = platformFeedbackTextToolsAi,
  ) {}

  async suggest(ticketId: number, auth: AuthRequestContext): Promise<FeedbackTriageDto> {
    const ticket = await this.feedback.getTicketForTextTools(ticketId, auth);
    if (!this.ai.isReady()) {
      throw new FeedbackServiceError('FEEDBACK_AI_UNAVAILABLE', 503, 'No chat-capable AI model is configured.');
    }
    const [subjects, candidates] = await Promise.all([
      this.feedback.listSubjects(),
      this.feedback.listTriageCandidates(ticketId, auth),
    ]);
    let raw: string;
    try {
      raw = await this.ai.complete(TRIAGE_SYSTEM_PROMPT, buildTriageUserPrompt(ticket, subjects, candidates), TRIAGE_ANSWER);
    } catch (error) {
      if (error instanceof FeedbackServiceError) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      throw new FeedbackServiceError('FEEDBACK_AI_FAILED', 502, `The AI model call failed: ${detail}`);
    }
    return parseTriage(raw, ticket, subjects, candidates);
  }
}
