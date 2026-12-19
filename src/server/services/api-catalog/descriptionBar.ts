import {
  CHAT_DESCRIPTION_LANGUAGE_BY_CULTURE,
  type DescriptionBarPoint,
} from '../../../shared/api/contracts/api-catalog/chatDescription';
import { OPERATION_RISKS } from '../../../shared/api/contracts/api-catalog/types';
import type { OperationDefinition } from './operationRegistry';

/**
 * #31 Phase 2 — the six-point description bar (docs/standards/ai-mcp.md §API descriptions for chat
 * matching). One implementation: the CI guard checks every catalog operation with it, and the
 * builders refuse to save a runtime API whose derived operation fails it.
 *
 *   1. summary: one English sentence
 *   2. purpose: English
 *   3. every input field described
 *   4. title and example prompts in en, fa and ar; at least two Persian examples
 *   5. output fields described for read operations
 *   6. a risk level, and a change is never "read"
 */

export type { DescriptionBarPoint };

export type DescriptionBarProblem = { operationId: string; point: DescriptionBarPoint; problem: string };

export const DESCRIPTION_BAR_CULTURES = ['us', 'ir', 'iq'] as const;
export type DescriptionBarCulture = typeof DESCRIPTION_BAR_CULTURES[number];

/** An operation's title and example prompts (one per line) in each culture. */
export type OperationTextsByCulture = Record<DescriptionBarCulture, { title?: string; examples?: string }>;

export const READ_OUTPUT_MISSING = 'read operation describes no output fields';

const ARABIC_SCRIPT = /[\u0600-\u06FF]/;
const SENTENCE_END = /[.!?](\s|$)/g;

export const exampleLines = (text: string | undefined): string[] => (
  (text ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
);

/** The operation's texts: inline ones (runtime and package operations), else the culture text of its keys. */
export const operationTextsByCulture = (
  operation: Pick<OperationDefinition, 'titleKey' | 'examplesKey' | 'texts'>,
  resolve: (key: string, cultureId: DescriptionBarCulture) => string | undefined,
): OperationTextsByCulture => {
  const texts = {} as OperationTextsByCulture;
  for (const cultureId of DESCRIPTION_BAR_CULTURES) {
    texts[cultureId] = operation.texts
      ? { title: operation.texts[cultureId].title, examples: operation.texts[cultureId].examples }
      : { title: resolve(operation.titleKey, cultureId), examples: resolve(operation.examplesKey, cultureId) };
  }
  return texts;
};

/** Every way one operation falls short of the bar. */
export const checkDescriptionBar = (
  operation: Pick<OperationDefinition, 'id' | 'summary' | 'purpose' | 'input' | 'output' | 'risk' | 'routes' | 'tags'>,
  texts: OperationTextsByCulture,
): DescriptionBarProblem[] => {
  const problems: DescriptionBarProblem[] = [];
  const add = (point: DescriptionBarPoint, problem: string) => problems.push({ operationId: operation.id, point, problem });
  const english = (point: DescriptionBarPoint, label: string, text: string) => {
    if (ARABIC_SCRIPT.test(text)) add(point, `${label} is not English`);
  };

  const summary = operation.summary?.trim() ?? '';
  if (!summary) add('summary', 'no summary');
  else if ((summary.match(SENTENCE_END) ?? []).length > 1) add('summary', 'summary is more than one sentence');
  english('summary', 'summary', summary);

  const purpose = operation.purpose?.trim() ?? '';
  if (!purpose) add('purpose', 'no purpose');
  english('purpose', 'purpose', purpose);

  for (const [name, property] of Object.entries(operation.input.properties)) {
    if (!property.description?.trim()) add('input', `input "${name}" has no description`);
    else english('input', `input "${name}"`, property.description);
  }

  for (const cultureId of DESCRIPTION_BAR_CULTURES) {
    const language = CHAT_DESCRIPTION_LANGUAGE_BY_CULTURE[cultureId];
    if (!texts[cultureId].title?.trim()) add('texts', `title missing in ${language}`);
    if (!texts[cultureId].examples?.trim()) add('texts', `examples missing in ${language}`);
  }
  if (exampleLines(texts.ir.examples).length < 2) add('texts', 'fewer than two Persian examples');

  for (const field of operation.output?.fields ?? []) {
    if (!field.description?.trim()) add('output', `output "${field.name}" has no description`);
    else english('output', `output "${field.name}"`, field.description);
  }
  if (operation.risk === 'read' && !operation.output?.fields?.length) add('output', READ_OUTPUT_MISSING);

  if (!(OPERATION_RISKS as readonly string[]).includes(operation.risk)) add('risk', `unknown risk "${operation.risk}"`);
  if (operation.risk === 'read' && (operation.routes.some((route) => route.method !== 'GET') || operation.tags?.includes('destructive'))) {
    add('risk', 'a change is marked "read"');
  }
  return problems;
};
