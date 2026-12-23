import type { OperationDefinition } from './operationRegistry';
import { countQuestionPhrases, OPERATION_TEXT_CULTURES, operationExamples, operationTitle } from './operationText';

/**
 * #321 R7 — find_operations ranking: BM25 over each operation's summary, purpose, id, and its
 * translated title and example prompts in every culture, with Persian/Arabic normalization and
 * prefix matching (Persian adds plural and adjective suffixes freely to the same stem).
 */

export const MAX_OPERATION_SEARCH_RESULTS = 15;

const MIN_TERM_LENGTH = 2;
const PREFIX_MIN_LENGTH = 3;
const PREFIX_MATCH_WEIGHT = 0.6;
/** A question about a number is answered by a list (its total), so lists go up. */
const COUNT_QUESTION_LIST_BOOST = 1.6;
const BM25_K1 = 1.2;
const BM25_B = 0.75;

/**
 * Arabic/Persian letter variants folded for matching, by code point: Arabic yeh and alef maksura to
 * Persian yeh, Arabic kaf to keheh, hamza/madda alef to alef, teh marbuta to heh. Harakat, superscript
 * alef, tatweel and ZWNJ (the same word is typed with and without it) are dropped.
 */
const FOLD_MAP = new Map<number, number>([
  [0x064a, 0x06cc], [0x0649, 0x06cc], [0x0643, 0x06a9], [0x0623, 0x0627], [0x0625, 0x0627], [0x0622, 0x0627], [0x0629, 0x0647],
]);

const isDropped = (code: number): boolean => (
  (code >= 0x064b && code <= 0x065f) || code === 0x0670 || code === 0x0640 || code === 0x200c
);

export const normalizeSearchText = (text: string): string => {
  let folded = '';
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (isDropped(code)) continue;
    const mapped = FOLD_MAP.get(code);
    folded += mapped === undefined ? char : String.fromCodePoint(mapped);
  }
  return folded.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
};

export const tokenizeSearchText = (text: string): string[] => {
  const terms: string[] = [];
  for (const match of normalizeSearchText(text).matchAll(/[\p{L}\p{N}]+/gu)) {
    if (match[0].length >= MIN_TERM_LENGTH) terms.push(match[0]);
  }
  return terms;
};

export const buildOperationSearchText = (operation: OperationDefinition): string => {
  const parts: string[] = [operation.id.replace(/[._-]/g, ' '), operation.summary, operation.purpose];
  if (operation.lookupFor) parts.push(`find ${operation.lookupFor}`);
  if (operation.searchTerms?.length) parts.push(operation.searchTerms.join('\n'));
  for (const cultureId of OPERATION_TEXT_CULTURES) {
    const title = operationTitle(operation, cultureId);
    const examples = operationExamples(operation, cultureId);
    if (title) parts.push(title);
    if (examples) parts.push(examples);
  }
  return parts.join('\n');
};

type IndexedOperation = { operation: OperationDefinition; termFreq: Map<string, number>; length: number };

const countTerms = (terms: string[]): Map<string, number> => {
  const freq = new Map<string, number>();
  for (const term of terms) freq.set(term, (freq.get(term) ?? 0) + 1);
  return freq;
};

const prefixRelated = (left: string, right: string): boolean => (
  left.length >= PREFIX_MIN_LENGTH && right.length >= PREFIX_MIN_LENGTH
  && (left.startsWith(right) || right.startsWith(left))
);

/** The terms without every occurrence of the phrases; longer phrases first. */
const withoutPhrases = (terms: readonly string[], phrases: readonly string[]): string[] => {
  let rest = [...terms];
  const sequences = phrases.map(tokenizeSearchText).filter((item) => item.length > 0).sort((a, b) => b.length - a.length);
  for (const sequence of sequences) {
    const next: string[] = [];
    for (let at = 0; at < rest.length;) {
      if (sequence.every((term, offset) => rest[at + offset] === term)) {
        at += sequence.length;
      } else {
        next.push(rest[at]!);
        at += 1;
      }
    }
    rest = next;
  }
  return rest;
};

/**
 * "How many X do we have" names X and nothing else: the count words and the filler are dropped, so
 * they do not pull in unrelated operations that happen to use them. Any other query stays as it is.
 */
const readQuery = (query: string): { terms: string[]; asksForCount: boolean } => {
  const terms = tokenizeSearchText(query);
  const { count, filler } = countQuestionPhrases();
  const withoutCount = withoutPhrases(terms, count);
  if (withoutCount.length === terms.length) return { terms, asksForCount: false };
  const subject = withoutPhrases(withoutCount, filler);
  return subject.length > 0 ? { terms: subject, asksForCount: true } : { terms, asksForCount: false };
};

const LIST_OUTPUT_FIELDS = new Set(['items', 'total', 'totalCount']);

const isListOperation = (operation: OperationDefinition): boolean => operation.risk === 'read' && (
  Boolean(operation.lookupFor)
  || /^list/i.test(operation.id.split('.').at(-1) ?? '')
  || (operation.output?.fields ?? []).some((field) => LIST_OUTPUT_FIELDS.has(field.name))
);

/** Ranks the given (already visible) operations for the query; at most 15, best first. */
export const searchOperations = (
  query: string,
  operations: readonly OperationDefinition[],
  limit = MAX_OPERATION_SEARCH_RESULTS,
): OperationDefinition[] => {
  const cap = Math.max(1, Math.min(limit, MAX_OPERATION_SEARCH_RESULTS));
  const { terms, asksForCount } = readQuery(query);
  const queryTerms = [...new Set(terms)];
  if (queryTerms.length === 0 || operations.length === 0) return [];

  const indexed: IndexedOperation[] = operations.map((operation) => {
    const terms = tokenizeSearchText(buildOperationSearchText(operation));
    return { operation, termFreq: countTerms(terms), length: terms.length };
  });
  const averageLength = indexed.reduce((sum, item) => sum + item.length, 0) / indexed.length || 1;

  const docFreq = new Map<string, number>();
  for (const item of indexed) {
    for (const term of item.termFreq.keys()) docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
  }

  const idf = (term: string): number => {
    const df = docFreq.get(term) ?? 0;
    return Math.log(1 + (indexed.length - df + 0.5) / (df + 0.5));
  };

  const scored = indexed.map((item) => {
    let score = 0;
    for (const queryTerm of queryTerms) {
      let best = 0;
      for (const [term, freq] of item.termFreq) {
        const weight = term === queryTerm ? 1 : prefixRelated(term, queryTerm) ? PREFIX_MATCH_WEIGHT : 0;
        if (weight === 0) continue;
        const tf = (freq * (BM25_K1 + 1)) / (freq + BM25_K1 * (1 - BM25_B + BM25_B * (item.length / averageLength)));
        best = Math.max(best, weight * idf(term) * tf);
      }
      score += best;
    }
    return { operation: item.operation, score: asksForCount && isListOperation(item.operation) ? score * COUNT_QUESTION_LIST_BOOST : score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.operation.id.localeCompare(right.operation.id))
    .slice(0, cap)
    .map((item) => item.operation);
};
