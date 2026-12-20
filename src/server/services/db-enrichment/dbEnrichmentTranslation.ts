import { z } from 'zod';
import type {
  DbEnrichmentDocumentation,
  DbEnrichmentKnowledgeLanguage,
  DbEnrichmentSettings,
  DbEnrichmentTranslationStatus,
} from '../../../shared/api/contracts/db-enrichment';
import type { DraftTaskRoute } from '../ai/localModels/draftTasks';
import { completeDraftTask } from '../ai/localModels/structuredDraft';
import { isAiBudgetExceededError } from '../../../core/ai/usage/aiUsageMeter';
import {
  findTranslations,
  saveTranslations,
  translationHashOf,
} from '../../domain/db-enrichment/dbEnrichmentTranslationRepository';

/**
 * #112 Phase 4 — translation at export time. Knowledge is written in one language; an export in
 * another language reads each text's stored translation. A translate run fills the store in
 * batches, so large databases are translated once in the background and every later export is
 * instant. Names of tables, columns and code are never translated: only the prose around them.
 */

const LANGUAGE_NAMES: Record<DbEnrichmentKnowledgeLanguage, string> = { en: 'English', fa: 'Persian', ar: 'Arabic' };

type TextMapper = (text: string) => string;

const mapText = (text: string | null | undefined, fn: TextMapper): string => (text && text.trim() ? fn(text) : text ?? '');
const mapOptional = (text: string | undefined, fn: TextMapper): string | undefined => (text === undefined ? undefined : mapText(text, fn));
const mapNullable = (text: string | null, fn: TextMapper): string | null => (text === null ? null : mapText(text, fn));
const mapList = (list: string[], fn: TextMapper): string[] => list.map((text) => mapText(text, fn));

/**
 * Calls `fn` on every prose text of the documentation and returns a copy with its answers: the one
 * walker both collecting the texts and applying their translations uses, so the two never differ.
 */
export const mapDocumentationTexts = (documentation: DbEnrichmentDocumentation, fn: TextMapper): DbEnrichmentDocumentation => ({
  ...documentation,
  objects: documentation.objects.map((object) => ({
    ...object,
    purpose: mapNullable(object.purpose, fn),
    columns: object.columns.map((column) => ({
      ...column,
      meaning: mapNullable(column.meaning, fn),
      ...(column.valueGlossary ? { valueGlossary: column.valueGlossary.map((entry) => ({ ...entry, meaning: mapText(entry.meaning, fn) })) } : {}),
    })),
    parameters: object.parameters.map((parameter) => ({ ...parameter, meaning: mapText(parameter.meaning, fn) })),
    relations: object.relations.map((relation) => ({ ...relation, intent: mapText(relation.intent, fn) })),
    ...(object.definitionInsight ? {
      definitionInsight: {
        ...object.definitionInsight,
        output: mapOptional(object.definitionInsight.output, fn),
        rules: mapList(object.definitionInsight.rules, fn),
        filters: mapList(object.definitionInsight.filters, fn),
        whenToUse: mapOptional(object.definitionInsight.whenToUse, fn),
      },
    } : {}),
  })),
  questions: documentation.questions.map((question) => (
    question.status === 'open' ? { ...question, question: mapText(question.question, fn) } : question
  )),
  domains: documentation.domains.map((domain) => ({
    ...domain,
    name: mapText(domain.name, fn),
    description: mapText(domain.description, fn),
  })),
  glossary: documentation.glossary.map((term) => ({
    ...term,
    term: mapText(term.term, fn),
    definition: mapText(term.definition, fn),
    synonyms: mapList(term.synonyms, fn),
  })),
});

/** The distinct texts of the documentation, trimmed. */
export const collectDocumentationTexts = (documentation: DbEnrichmentDocumentation): string[] => {
  const texts = new Set<string>();
  mapDocumentationTexts(documentation, (text) => {
    texts.add(text.trim());
    return text;
  });
  return [...texts];
};

const needsTranslation = (documentation: DbEnrichmentDocumentation, language: DbEnrichmentKnowledgeLanguage): boolean => (
  documentation.language !== language
);

/** How much of the documentation is translated into `language`. */
export const translationStatus = async (
  documentation: DbEnrichmentDocumentation,
  language: DbEnrichmentKnowledgeLanguage,
): Promise<DbEnrichmentTranslationStatus> => {
  const texts = collectDocumentationTexts(documentation);
  const base = { dataSourceId: documentation.dataSourceId, language, knowledgeLanguage: documentation.language, total: texts.length };
  if (!needsTranslation(documentation, language)) return { ...base, translated: texts.length, missingChars: 0 };
  const stored = await findTranslations(language, texts.map(translationHashOf));
  const missing = texts.filter((text) => !stored.has(translationHashOf(text)));
  return { ...base, translated: texts.length - missing.length, missingChars: missing.reduce((sum, text) => sum + text.length, 0) };
};

/** The documentation in `language`: stored translations replace texts; a text not translated yet stays as it is. */
export const localizeDocumentation = async (
  documentation: DbEnrichmentDocumentation,
  language: DbEnrichmentKnowledgeLanguage,
): Promise<{ documentation: DbEnrichmentDocumentation; untranslated: number }> => {
  if (!needsTranslation(documentation, language)) return { documentation, untranslated: 0 };
  const texts = collectDocumentationTexts(documentation);
  const stored = await findTranslations(language, texts.map(translationHashOf));
  const untranslated = texts.filter((text) => !stored.has(translationHashOf(text))).length;
  const localized = mapDocumentationTexts(documentation, (text) => stored.get(translationHashOf(text)) ?? text);
  // Two words can translate to one: a term's other words stay distinct and differ from the term.
  const glossary = localized.glossary.map((term) => {
    const seen = new Set([term.term.trim().toLowerCase()]);
    const synonyms = term.synonyms.filter((synonym) => {
      const key = synonym.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return { ...term, synonyms };
  });
  return { documentation: { ...localized, language, glossary }, untranslated };
};

const translationAnswerSchema = z.object({
  items: z.array(z.object({ id: z.number().int(), text: z.string() })),
});
export type TranslationAnswer = z.infer<typeof translationAnswerSchema>;

export const buildTranslationSystemPrompt = (from: DbEnrichmentKnowledgeLanguage, to: DbEnrichmentKnowledgeLanguage): string => [
  `You translate database documentation from ${LANGUAGE_NAMES[from]} to ${LANGUAGE_NAMES[to]}.`,
  'Each item is one short text: a description, a meaning, a rule, a domain name or a glossary term.',
  'Keep names of tables, views, columns, procedures, functions, parameters, SQL and code exactly as written; do not translate or transliterate them.',
  'Keep numbers, units and placeholders unchanged. Use the terms a business analyst would use.',
  'Return JSON: {"items":[{"id":<the item id>,"text":"<the translation>"}]} with one entry for every item, in any order.',
].join('\n');

/** Splits texts into requests by count and size; a text longer than the size limit goes alone. */
export const batchTexts = (texts: string[], maxCount: number, maxChars: number): string[][] => {
  const batches: string[][] = [];
  let current: string[] = [];
  let chars = 0;
  for (const text of texts) {
    if (current.length > 0 && (current.length >= maxCount || chars + text.length > maxChars)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(text);
    chars += text.length;
  }
  if (current.length > 0) batches.push(current);
  return batches;
};

const extractJson = (text: string): unknown => {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
};

export type TranslateContext = {
  documentation: DbEnrichmentDocumentation;
  language: DbEnrichmentKnowledgeLanguage;
  settings: DbEnrichmentSettings;
  /** The run's models, cheapest first. */
  ladder: DraftTaskRoute[];
  emit: (message: string) => Promise<void>;
  onProgress?: (done: number, total: number) => Promise<void>;
  /** For tests: replaces the model call. */
  ask?: (system: string, userContent: string, route: DraftTaskRoute) => Promise<TranslationAnswer | null>;
};

export type TranslateResult = { total: number; translated: number; failed: number; stopped: boolean };

/** Translates the texts not stored yet into the context's language and stores them, batch by batch. */
export const translateDocumentation = async (ctx: TranslateContext): Promise<TranslateResult> => {
  const { documentation, language, settings } = ctx;
  if (!needsTranslation(documentation, language)) {
    await ctx.emit(`The knowledge is already in ${LANGUAGE_NAMES[language]}: nothing to translate.`);
    return { total: 0, translated: 0, failed: 0, stopped: false };
  }
  const texts = collectDocumentationTexts(documentation);
  const stored = await findTranslations(language, texts.map(translationHashOf));
  const missing = texts.filter((text) => !stored.has(translationHashOf(text)));
  await ctx.emit(`${texts.length - missing.length} of ${texts.length} text(s) are translated into ${LANGUAGE_NAMES[language]} already; ${missing.length} to go.`);
  if (missing.length === 0) return { total: 0, translated: 0, failed: 0, stopped: false };

  const system = buildTranslationSystemPrompt(documentation.language, language);
  const batches = batchTexts(missing, settings.export.translationBatchSize, settings.export.translationBatchChars);
  let translated = 0;
  let failed = 0;
  let done = 0;
  for (const batch of batches) {
    const userContent = JSON.stringify({ items: batch.map((text, index) => ({ id: index, text })) });
    let saved = false;
    for (const route of ctx.ladder) {
      try {
        const answer = ctx.ask
          ? await ctx.ask(system, userContent, route)
          : await (async () => {
            const completion = await completeDraftTask({
              route,
              messages: [{ role: 'user', content: userContent }],
              system,
              schema: translationAnswerSchema,
              schemaName: 'translations',
            });
            const parsed = translationAnswerSchema.safeParse(completion.value ?? extractJson(completion.text));
            return parsed.success ? parsed.data : null;
          })();
        if (!answer) continue;
        const entries = answer.items
          .filter((item) => item.id >= 0 && item.id < batch.length && item.text.trim())
          .map((item) => ({ sourceText: batch[item.id], translatedText: item.text }));
        const unique = new Map(entries.map((entry) => [entry.sourceText, entry]));
        await saveTranslations(language, [...unique.values()], route.modelId);
        translated += unique.size;
        failed += batch.length - unique.size;
        saved = true;
        break;
      } catch (error) {
        if (isAiBudgetExceededError(error)) {
          await ctx.emit('The AI budget is spent: translation stopped. The texts translated so far are kept.');
          return { total: missing.length, translated, failed: missing.length - translated, stopped: true };
        }
        await ctx.emit(`Model ${route.modelId} failed on a translation batch (${error instanceof Error ? error.message.slice(0, 200) : 'error'}).`);
      }
    }
    if (!saved) failed += batch.length;
    done += batch.length;
    if (ctx.onProgress) await ctx.onProgress(done, missing.length);
  }
  await ctx.emit(`Translated ${translated} text(s) into ${LANGUAGE_NAMES[language]}${failed > 0 ? `; ${failed} could not be translated and stay in ${LANGUAGE_NAMES[documentation.language]}` : ''}.`);
  return { total: missing.length, translated, failed, stopped: false };
};
