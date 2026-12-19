import { z } from 'zod';

/**
 * #31 Phase 2 (decision 13) — the chat description a builder stores with an API made at runtime
 * (a Server Function in `metadataJson.chatDescription`, a Data API endpoint in
 * `EdgeApiOperation.chatDescription`). The runtime catalog operation is built from it, so the
 * assistant can match the API to what a user asks in Persian or English. Summary, purpose and
 * field texts are English; title and examples come in en, fa and ar.
 */

export const CHAT_DESCRIPTION_LANGUAGES = ['en', 'fa', 'ar'] as const;
export type ChatDescriptionLanguage = typeof CHAT_DESCRIPTION_LANGUAGES[number];

/** Operation text cultures (culture packs) and the description language each one reads. */
export const CHAT_DESCRIPTION_LANGUAGE_BY_CULTURE = { us: 'en', ir: 'fa', iq: 'ar' } as const satisfies Record<string, ChatDescriptionLanguage>;

const languageTexts = <T extends z.ZodTypeAny>(item: T) => z.object({ en: item, fa: item, ar: item }).strict();

export const chatDescriptionSchema = z.object({
  /** English, one sentence: what it does. */
  summary: z.string(),
  /** English: when to use it. */
  purpose: z.string(),
  title: languageTexts(z.string()),
  /** Example requests a user would type, one per item. */
  examples: languageTexts(z.array(z.string())),
  /** English description of each input field, by field name. */
  fields: z.record(z.string(), z.string()).optional(),
  /** English description of each output field of a read, by field name. */
  outputFields: z.record(z.string(), z.string()).optional(),
}).strict();

export type ChatDescription = z.infer<typeof chatDescriptionSchema>;

export const emptyChatDescription = (): ChatDescription => ({
  summary: '',
  purpose: '',
  title: { en: '', fa: '', ar: '' },
  examples: { en: [], fa: [], ar: [] },
});

/** A stored value, or null when it is missing or not a chat description. */
export const parseChatDescription = (value: unknown): ChatDescription | null => {
  const parsed = chatDescriptionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};

/** One way the derived operation falls short of the description bar. */
export type DescriptionBarPoint = 'summary' | 'purpose' | 'input' | 'texts' | 'output' | 'risk';

export type DescriptionProblem = { point: DescriptionBarPoint; problem: string };

/** The operation a draft or a check is about: its input and output field names. */
export type ChatDescriptionTarget = {
  operationId: string;
  method: string;
  path: string;
  inputFields: string[];
  outputFields: string[];
};

/**
 * POST /api/api-catalog/draft-description — the assistant drafts a chat description for an API
 * the builder is editing. Nothing is saved.
 */
export type DraftChatDescriptionRequest =
  | { kind: 'server-function'; item: Record<string, unknown> }
  | { kind: 'data-api'; edgeModelId: string; key: string; label: string; operation: Record<string, unknown> };

export type DraftChatDescriptionResponse = {
  description: ChatDescription;
  /** What the draft still lacks; the builder fixes these before saving. */
  problems: DescriptionProblem[];
  target: ChatDescriptionTarget;
};
