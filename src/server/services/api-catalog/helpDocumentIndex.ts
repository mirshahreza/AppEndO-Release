import fs from 'node:fs';
import path from 'node:path';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { buildOperationSearchText, tokenizeSearchText } from './operationSearch';
import type { OperationDefinition } from './operationRegistry';
import {
  chunkVisibleToPrincipal,
  defaultAudiencesForCultureKey,
  defaultAudiencesForDocPath,
  parseDocFrontMatterAudiences,
  type HelpAudience,
} from './helpAudience';

/**
 * #321 phase 3 — lexical index for search_help: docs, in-app culture strings, operation summaries.
 */

export const MAX_HELP_SEARCH_RESULTS = 10;
export const HELP_EXCERPT_MAX_CHARS = 600;

export type HelpSourceKind = 'doc' | 'culture' | 'operation';

export type HelpChunk = {
  id: string;
  sourceKind: HelpSourceKind;
  reference: string;
  title: string;
  body: string;
  audiences: HelpAudience[];
};

export type HelpSearchHit = {
  sourceKind: HelpSourceKind;
  reference: string;
  title: string;
  excerpt: string;
  score: number;
};

const BM25_K1 = 1.2;
const BM25_B = 0.75;
const PREFIX_MIN_LENGTH = 3;
const PREFIX_MATCH_WEIGHT = 0.6;

const prefixRelated = (left: string, right: string): boolean => (
  left.length >= PREFIX_MIN_LENGTH && right.length >= PREFIX_MIN_LENGTH
  && (left.startsWith(right) || right.startsWith(left))
);

const CULTURE_PACK_ROOT = 'src/core/system-extensions/culture-packs';
const CULTURE_FILE_PATTERN = /locale-(pageGuide|settingsForms|settingsExtended|endo)\.json$/i;
const CULTURE_KEY_PATTERN = /(hint|helper|description|guide|help)/i;

const isCultureHelpKey = (key: string, fileName: string): boolean => (
  CULTURE_FILE_PATTERN.test(fileName) || CULTURE_KEY_PATTERN.test(key)
);

const listMarkdownFiles = (rootDir: string, relativeRoot: string, into: string[]): void => {
  if (!fs.existsSync(rootDir)) return;
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const abs = path.join(rootDir, entry.name);
    const rel = `${relativeRoot}${entry.name}${entry.isDirectory() ? '/' : ''}`;
    if (entry.isDirectory()) {
      if (rel.replace(/\\/g, '/').toLowerCase().startsWith('docs/archive/')) continue;
      listMarkdownFiles(abs, rel, into);
    } else if (entry.name.endsWith('.md')) {
      into.push(rel.replace(/\\/g, '/'));
    }
  }
};

const splitMarkdownSections = (relativePath: string, markdown: string, audiences: HelpAudience[]): HelpChunk[] => {
  const stripped = markdown.replace(/^---[\s\S]*?---\n?/, '');
  const lines = stripped.split('\n');
  const chunks: HelpChunk[] = [];
  let heading = path.basename(relativePath, '.md');
  let buffer: string[] = [];

  const flush = (): void => {
    const body = buffer.join('\n').trim();
    buffer = [];
    if (body.length < 40) return;
    const id = `${relativePath}#${heading}`;
    chunks.push({
      id,
      sourceKind: 'doc',
      reference: relativePath,
      title: heading,
      body,
      audiences,
    });
  };

  for (const line of lines) {
    const h1 = line.match(/^#\s+(.+)/);
    const h2 = line.match(/^##\s+(.+)/);
    if (h1 || h2) {
      flush();
      heading = (h2?.[1] ?? h1?.[1] ?? heading).trim();
      continue;
    }
    buffer.push(line);
  }
  flush();
  if (chunks.length === 0 && stripped.trim().length >= 40) {
    chunks.push({
      id: relativePath,
      sourceKind: 'doc',
      reference: relativePath,
      title: heading,
      body: stripped.trim(),
      audiences,
    });
  }
  return chunks;
};

const flattenCultureJson = (
  value: unknown,
  prefix: string,
  fileName: string,
  into: Array<{ key: string; text: string }>,
): void => {
  if (typeof value === 'string') {
    if (value.trim().length >= 8 && isCultureHelpKey(prefix, fileName)) {
      into.push({ key: prefix, text: value.trim() });
    }
    return;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const next = prefix ? `${prefix}.${key}` : key;
    flattenCultureJson(child, next, fileName, into);
  }
};

const walkCultureFiles = (repoRoot: string): HelpChunk[] => {
  const root = path.join(repoRoot, CULTURE_PACK_ROOT);
  const chunks: HelpChunk[] = [];
  if (!fs.existsSync(root)) return chunks;

  const visit = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(abs);
        continue;
      }
      if (!entry.name.endsWith('.json')) continue;
      const rel = path.relative(repoRoot, abs).replace(/\\/g, '/');
      let parsed: unknown;
      try {
        parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
      } catch {
        continue;
      }
      const pairs: Array<{ key: string; text: string }> = [];
      flattenCultureJson(parsed, '', entry.name, pairs);
      for (const pair of pairs) {
        chunks.push({
          id: `culture:${pair.key}`,
          sourceKind: 'culture',
          reference: `${rel} · ${pair.key}`,
          title: pair.key.split('.').slice(-2).join('.'),
          body: pair.text,
          audiences: defaultAudiencesForCultureKey(pair.key),
        });
      }
    }
  };
  visit(root);
  return chunks;
};

const buildDocChunks = (repoRoot: string): HelpChunk[] => {
  const relPaths: string[] = [];
  listMarkdownFiles(path.join(repoRoot, 'docs'), 'docs/', relPaths);
  const chunks: HelpChunk[] = [];
  for (const rel of relPaths) {
    const abs = path.join(repoRoot, rel);
    let text: string;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const audiences = parseDocFrontMatterAudiences(text) ?? defaultAudiencesForDocPath(rel);
    if (audiences.length === 0) continue;
    chunks.push(...splitMarkdownSections(rel, text, audiences));
  }
  return chunks;
};

const buildOperationChunks = (operations: readonly OperationDefinition[]): HelpChunk[] => (
  operations.map((operation) => ({
    id: `operation:${operation.id}`,
    sourceKind: 'operation' as const,
    reference: operation.id,
    title: operation.summary,
    body: buildOperationSearchText(operation),
    audiences: ['user', 'admin'] as HelpAudience[],
  }))
);

type IndexedHelpChunk = HelpChunk & {
  termFreq: Map<string, number>;
  length: number;
};

let cachedChunks: HelpChunk[] | null = null;
let cachedAt = 0;
const INDEX_TTL_MS = 60_000;

const buildChunks = (operations: readonly OperationDefinition[]): HelpChunk[] => {
  const repoRoot = process.cwd();
  return [
    ...buildDocChunks(repoRoot),
    ...walkCultureFiles(repoRoot),
    ...buildOperationChunks(operations),
  ];
};

const getChunks = (operations: readonly OperationDefinition[]): HelpChunk[] => {
  if (cachedChunks && Date.now() - cachedAt < INDEX_TTL_MS) return cachedChunks;
  cachedChunks = buildChunks(operations);
  cachedAt = Date.now();
  return cachedChunks;
};

export const invalidateHelpDocumentIndex = (): void => {
  cachedChunks = null;
  cachedAt = 0;
};

export const resetHelpDocumentIndexForTests = (): void => {
  invalidateHelpDocumentIndex();
};

const excerptFromBody = (body: string, queryTerms: string[]): string => {
  const trimmed = body.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= HELP_EXCERPT_MAX_CHARS) return trimmed;
  const lower = trimmed.toLowerCase();
  for (const term of queryTerms) {
    const index = lower.indexOf(term);
    if (index >= 0) {
      const start = Math.max(0, index - 120);
      const slice = trimmed.slice(start, start + HELP_EXCERPT_MAX_CHARS);
      return `${start > 0 ? '…' : ''}${slice}${start + HELP_EXCERPT_MAX_CHARS < trimmed.length ? '…' : ''}`;
    }
  }
  return `${trimmed.slice(0, HELP_EXCERPT_MAX_CHARS)}…`;
};

export const searchHelpChunks = (
  query: string,
  principal: FunctionDocAccessPrincipal,
  operations: readonly OperationDefinition[],
  limit = MAX_HELP_SEARCH_RESULTS,
): HelpSearchHit[] => {
  const cap = Math.max(1, Math.min(limit, MAX_HELP_SEARCH_RESULTS));
  const queryTerms = [...new Set(tokenizeSearchText(query))];
  if (queryTerms.length === 0) return [];

  const visible = getChunks(operations).filter((chunk) => chunkVisibleToPrincipal(chunk.audiences, principal));
  if (visible.length === 0) return [];

  const indexed: IndexedHelpChunk[] = visible.map((chunk) => {
    const terms = tokenizeSearchText(`${chunk.title}\n${chunk.body}`);
    const termFreq = new Map<string, number>();
    for (const term of terms) termFreq.set(term, (termFreq.get(term) ?? 0) + 1);
    return { ...chunk, termFreq, length: terms.length };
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
    return { item, score };
  });

  return scored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.item.reference.localeCompare(b.item.reference))
    .slice(0, cap)
    .map(({ item, score }) => ({
      sourceKind: item.sourceKind,
      reference: item.reference,
      title: item.title,
      excerpt: excerptFromBody(item.body, queryTerms),
      score,
    }));
};