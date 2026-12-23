import { normalizeSearchText, tokenizeSearchText } from '../api-catalog/operationSearch';

/** #203 — finds the parts of documents that speak of a question (BM25, as in the help search). */

const CHUNK_CHARS = 1_200;
const EXCERPT_CHARS = 600;
const BM25_K1 = 1.2;
const BM25_B = 0.75;
const PREFIX_WEIGHT = 0.6;
const MIN_PREFIX = 3;
/** Different parts of one document in the answer. */
const MAX_PER_DOCUMENT = 2;

export type SearchableDocument = { key: string; title: string; text: string };
export type DocumentMatch = { key: string; offset: number; excerpt: string };

export const queryTermsOf = (query: string): string[] => [...new Set(tokenizeSearchText(query))].slice(0, 12);

/** What a document must contain to be looked at: a longer word also without its ending. */
export const searchStem = (term: string): string => (term.length > 5 ? term.slice(0, Math.max(4, term.length - 3)) : term);

const chunksOf = (text: string): Array<{ offset: number; body: string }> => {
  const chunks: Array<{ offset: number; body: string }> = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + CHUNK_CHARS);
    if (end < text.length) {
      // Ends at a line or a word where it can.
      const line = text.lastIndexOf('\n', end);
      const word = text.lastIndexOf(' ', end);
      if (line > start + CHUNK_CHARS / 2) end = line;
      else if (word > start + CHUNK_CHARS / 2) end = word;
    }
    chunks.push({ offset: start, body: text.slice(start, end) });
    start = end;
  }
  return chunks;
};

const excerptOf = (body: string, terms: readonly string[]): string => {
  if (body.length <= EXCERPT_CHARS) return body.trim();
  const words = [...body.matchAll(/[\p{L}\p{N}]+/gu)];
  const first = words.find((word) => {
    const folded = normalizeSearchText(word[0]);
    return terms.some((term) => folded.startsWith(searchStem(term)));
  });
  const start = Math.max(0, Math.min((first?.index ?? 0) - 150, body.length - EXCERPT_CHARS));
  return `${start > 0 ? '…' : ''}${body.slice(start, start + EXCERPT_CHARS).trim()}${start + EXCERPT_CHARS < body.length ? '…' : ''}`;
};

export const rankDocumentParts = (documents: readonly SearchableDocument[], terms: readonly string[], limit: number): DocumentMatch[] => {
  type Scored = { key: string; offset: number; body: string; length: number; counts: number[]; inTitle: number };
  const parts: Scored[] = [];
  const docFreq = terms.map(() => 0);
  let total = 0;
  let totalLength = 0;
  for (const document of documents) {
    const titleWords = new Set(tokenizeSearchText(document.title));
    const inTitle = terms.filter((term) => titleWords.has(term)).length;
    for (const { offset, body } of chunksOf(document.text || document.title)) {
      const words = tokenizeSearchText(body);
      const counts = terms.map((term) => words.reduce((sum, word) => sum + (
        word === term ? 1
          : word.length >= MIN_PREFIX && term.length >= MIN_PREFIX && (word.startsWith(term) || term.startsWith(word)) ? PREFIX_WEIGHT : 0
      ), 0));
      total += 1;
      totalLength += words.length;
      counts.forEach((count, index) => { if (count > 0) docFreq[index]! += 1; });
      if (inTitle > 0 || counts.some((count) => count > 0)) parts.push({ key: document.key, offset, body, length: words.length, counts, inTitle });
    }
  }
  const average = totalLength / total || 1;
  const scored = parts.map((part) => ({
    part,
    score: part.inTitle + part.counts.reduce((sum, count, index) => {
      if (count === 0) return sum;
      const idf = Math.log(1 + (total - docFreq[index]! + 0.5) / (docFreq[index]! + 0.5));
      return sum + (idf * count * (BM25_K1 + 1)) / (count + BM25_K1 * (1 - BM25_B + BM25_B * (part.length / average)));
    }, 0),
  })).sort((a, b) => b.score - a.score || a.part.offset - b.part.offset);

  const taken = new Map<string, number>();
  const matches: DocumentMatch[] = [];
  for (const { part } of scored) {
    if (matches.length >= limit) break;
    const count = taken.get(part.key) ?? 0;
    if (count >= MAX_PER_DOCUMENT) continue;
    taken.set(part.key, count + 1);
    matches.push({ key: part.key, offset: part.offset, excerpt: excerptOf(part.body, terms) });
  }
  return matches;
};
