import { splitSqlGoBatches } from './packageDbScriptSql';

/**
 * Install-script order for package db_objects.
 *
 * SQL Server binds names while creating views, functions, tables, and
 * ALTER TABLE column / CHECK / DEFAULT definitions. Those references are
 * hard edges. Procedures use deferred name resolution, so their references
 * are soft edges: honored when they do not create a cycle, dropped when they
 * would. Manual priority is the tie-break among scripts that are otherwise
 * ready.
 */

export type PackageDbScriptSource = {
  id: string;
  sql: string;
};

type PackageDbCreatedObject = {
  /** Lowercase unqualified name, or `table.column` for a column introduced by ALTER. */
  name: string;
  kind: 'table' | 'view' | 'function' | 'procedure' | 'trigger' | 'column';
};

type PackageDbForwardReference = {
  consumerId: string;
  objectName: string;
  providerId: string;
};

export class PackageDbObjectOrderCycleError extends Error {
  readonly cycle: readonly string[];

  constructor(cycle: readonly string[]) {
    super(`cycle: ${cycle.join(' -> ')}`);
    this.name = 'PackageDbObjectOrderCycleError';
    this.cycle = cycle;
  }
}

const CREATE_OBJECT_RE =
  /\bcreate\s+(?:or\s+alter\s+)?(view|function|proc(?:edure)?|table|trigger)\s+(?:(?:\[dbo\]|dbo)\s*\.\s*)?(?:\[([^\]]+)\]|([A-Za-z_][\w]*))/gi;

const IDENT_RE = /\[([^\]]+)\]|([A-Za-z_][\w]*)/y;

type BindingRegion = {
  kind: 'hard' | 'soft';
  /** Masked SQL (comments and string literals blanked), or raw string-literal text. */
  text: string;
  /** Original batch index, for same-file forward checks. */
  batchIndex: number;
  refs: string[];
  /** False for extracted string literals, which are not CREATE statements. */
  ownsCreates: boolean;
};

type ScriptBinding = {
  creates: PackageDbCreatedObject[];
  /** Object and `table.column` names referenced from binding definitions. */
  hardRefs: string[];
  softRefs: string[];
  regions: BindingRegion[];
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Blank comments and string literals so scanners do not treat them as identifiers. */
function maskSqlCommentsAndStrings(sql: string): string {
  let out = '';
  let inSingle = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index]!;
    const next = sql[index + 1];
    if (inLineComment) {
      out += char === '\n' ? '\n' : ' ';
      if (char === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false;
        out += '  ';
        index += 1;
        continue;
      }
      out += char === '\n' ? '\n' : ' ';
      continue;
    }
    if (inSingle) {
      if (char === "'" && next === "'") {
        out += '  ';
        index += 1;
        continue;
      }
      if (char === "'") {
        inSingle = false;
        out += ' ';
        continue;
      }
      out += char === '\n' ? '\n' : ' ';
      continue;
    }
    if (char === '-' && next === '-') {
      inLineComment = true;
      out += '  ';
      index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      inBlockComment = true;
      out += '  ';
      index += 1;
      continue;
    }
    if (char === "'") {
      inSingle = true;
      out += ' ';
      continue;
    }
    out += char;
  }
  return out;
}

function normalizeIdent(raw: string): string {
  return raw.replace(/[[\]]/g, '').trim().toLowerCase();
}

function readIdent(sql: string, index: number): { name: string; end: number } | null {
  IDENT_RE.lastIndex = index;
  const match = IDENT_RE.exec(sql);
  if (!match || match.index !== index) return null;
  const name = normalizeIdent(match[1] || match[2] || '');
  if (!name) return null;
  return { name, end: index + match[0].length };
}

function skipSpace(sql: string, index: number): number {
  let cursor = index;
  while (cursor < sql.length && /\s/.test(sql[cursor]!)) cursor += 1;
  return cursor;
}

function readQualifiedName(sql: string, index: number): { name: string; end: number } | null {
  const first = readIdent(sql, skipSpace(sql, index));
  if (!first) return null;
  let cursor = first.end;
  const after = skipSpace(sql, cursor);
  if (sql[after] === '.') {
    const second = readIdent(sql, skipSpace(sql, after + 1));
    if (!second) return { name: first.name, end: first.end };
    if (first.name === 'dbo') return { name: second.name, end: second.end };
    return { name: `${first.name}.${second.name}`, end: second.end };
  }
  return { name: first.name, end: first.end };
}

function matchingParen(sql: string, openIndex: number): number {
  let depth = 0;
  for (let index = openIndex; index < sql.length; index += 1) {
    const char = sql[index]!;
    if (char === '(') depth += 1;
    else if (char === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

const COLUMN_SKIP = new Set([
  'constraint',
  'primary',
  'unique',
  'foreign',
  'check',
  'index',
  'key',
  'with',
  'period',
]);

function statementEnd(sql: string, index: number): number {
  let depth = 0;
  for (let cursor = index; cursor < sql.length; cursor += 1) {
    const char = sql[cursor]!;
    if (char === '(') depth += 1;
    else if (char === ')') depth = Math.max(0, depth - 1);
    else if (char === ';' && depth === 0) return cursor;
  }
  return sql.length;
}

function columnNamesInTableBody(body: string): string[] {
  const names: string[] = [];
  let depth = 0;
  let start = 0;
  const parts: string[] = [];
  for (let index = 0; index <= body.length; index += 1) {
    const char = index === body.length ? ',' : body[index]!;
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    else if (char === ',' && depth === 0) {
      parts.push(body.slice(start, index));
      start = index + 1;
    }
  }
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const ident = readIdent(trimmed, skipSpace(trimmed, 0));
    if (!ident || COLUMN_SKIP.has(ident.name)) continue;
    names.push(ident.name);
  }
  return names;
}

function createKind(keyword: string): PackageDbCreatedObject['kind'] {
  if (keyword === 'proc' || keyword === 'procedure') return 'procedure';
  if (keyword === 'view' || keyword === 'function' || keyword === 'table' || keyword === 'trigger') {
    return keyword;
  }
  return 'table';
}

function collectCreates(masked: string): PackageDbCreatedObject[] {
  const creates: PackageDbCreatedObject[] = [];
  const tableColumns = new Map<string, string[]>();

  for (const match of masked.matchAll(CREATE_OBJECT_RE)) {
    const kind = createKind((match[1] || '').toLowerCase());
    const name = normalizeIdent(match[2] || match[3] || '');
    if (!name || name === 'dbo') continue;
    creates.push({ name, kind });
    if (kind !== 'table') continue;
    const afterName = (match.index ?? 0) + match[0].length;
    const open = skipSpace(masked, afterName);
    if (masked[open] !== '(') continue;
    const close = matchingParen(masked, open);
    if (close < 0) continue;
    tableColumns.set(name, columnNamesInTableBody(masked.slice(open + 1, close)));
  }

  const intoRe = /\binto\s+/gi;
  for (const match of masked.matchAll(intoRe)) {
    const index = match.index ?? 0;
    const before = masked.slice(Math.max(0, index - 40), index);
    if (/\binsert\s*$/i.test(before)) continue;
    const qualified = readQualifiedName(masked, index + match[0].length);
    if (!qualified || qualified.name.includes('.')) continue;
    if (!creates.some((item) => item.kind === 'table' && item.name === qualified.name)) {
      creates.push({ name: qualified.name, kind: 'table' });
    }
  }

  const alterRe = /\balter\s+table\s+/gi;
  for (const match of masked.matchAll(alterRe)) {
    const headerEnd = (match.index ?? 0) + match[0].length;
    const table = readQualifiedName(masked, headerEnd);
    if (!table) continue;
    const tableName = table.name.includes('.') ? table.name.split('.').pop()! : table.name;
    const windowEnd = statementEnd(masked, table.end);
    const window = masked.slice(table.end, windowEnd);
    const addMatch = /\badd\b/i.exec(window);
    if (!addMatch) continue;
    let cursor = addMatch.index + addMatch[0].length;
    cursor = skipSpace(window, cursor);
    if (/^constraint\b/i.test(window.slice(cursor))) continue;
    if (/^column\b/i.test(window.slice(cursor))) {
      cursor = skipSpace(window, cursor + 'column'.length);
    }
    const column = readIdent(window, cursor);
    if (!column || COLUMN_SKIP.has(column.name)) continue;
    const baseColumns = tableColumns.get(tableName) ?? [];
    if (baseColumns.includes(column.name)) continue;
    const qualified = `${tableName}.${column.name}`;
    if (!creates.some((item) => item.name === qualified)) {
      creates.push({ name: qualified, kind: 'column' });
    }
  }

  return creates;
}

/** String literal bodies (quotes removed). Dynamic SQL is not bound at CREATE time. */
function extractSqlStringLiterals(sql: string): string {
  const parts: string[] = [];
  let inSingle = false;
  let inLineComment = false;
  let inBlockComment = false;
  let current = '';
  for (let index = 0; index < sql.length; index += 1) {
    const char = sql[index]!;
    const next = sql[index + 1];
    if (inLineComment) {
      if (char === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }
    if (inSingle) {
      if (char === "'" && next === "'") {
        current += "'";
        index += 1;
        continue;
      }
      if (char === "'") {
        inSingle = false;
        parts.push(current);
        current = '';
        continue;
      }
      current += char;
      continue;
    }
    if (char === '-' && next === '-') {
      inLineComment = true;
      index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      inBlockComment = true;
      index += 1;
      continue;
    }
    if (char === "'") inSingle = true;
  }
  return parts.join('\n');
}

function splitRegions(masked: string, batchIndex: number): BindingRegion[] {
  const starter =
    /\bcreate\s+(?:or\s+alter\s+)?(view|function|proc(?:edure)?|table|trigger)\b|\balter\s+table\b/gi;
  const starts: Array<{ index: number; soft: boolean }> = [];
  for (const match of masked.matchAll(starter)) {
    const keyword = (match[1] || '').toLowerCase();
    starts.push({
      index: match.index ?? 0,
      soft: keyword === 'proc' || keyword === 'procedure',
    });
  }
  if (starts.length === 0) {
    return masked.trim() ? [{ kind: 'hard', text: masked, batchIndex, refs: [], ownsCreates: true }] : [];
  }
  const regions: BindingRegion[] = [];
  const preamble = masked.slice(0, starts[0]!.index);
  if (preamble.trim()) regions.push({ kind: 'hard', text: preamble, batchIndex, refs: [], ownsCreates: true });
  for (let index = 0; index < starts.length; index += 1) {
    const current = starts[index]!;
    const end = index + 1 < starts.length ? starts[index + 1]!.index : masked.length;
    regions.push({
      kind: current.soft ? 'soft' : 'hard',
      text: masked.slice(current.index, end),
      batchIndex,
      refs: [],
      ownsCreates: true,
    });
  }
  return regions;
}

/** DROP does not bind the target. Guarded drops run before the object exists. */
function withoutDropStatements(sql: string): string {
  return sql.replace(
    /\bdrop\s+(?:table|view|function|proc(?:edure)?|trigger|index|synonym)\s+(?:if\s+exists\s+)?(?:(?:\[dbo\]|dbo)\s*\.\s*)?(?:\[[^\]]+\]|[A-Za-z_][\w]*)/gi,
    ' ',
  );
}

function findWholeNameRefs(text: string, names: readonly string[]): string[] {
  if (!text.trim() || names.length === 0) return [];
  const ordered = [...names].sort((left, right) => right.length - left.length);
  const re = new RegExp(`\\b(?:${ordered.map(escapeRegExp).join('|')})\\b`, 'gi');
  const found = new Set<string>();
  for (const match of text.matchAll(re)) {
    const start = match.index ?? 0;
    if (start > 0 && text[start - 1] === '@') continue;
    found.add(match[0]!.toLowerCase());
  }
  return [...found];
}

function columnRefPattern(column: string): RegExp {
  return new RegExp(`(?:\\.|\\[)\\s*\\[?${escapeRegExp(column)}\\]?(?![\\w])`, 'i');
}

type ResolvedCatalog = {
  bindings: Map<string, ScriptBinding>;
  /** Introduced columns: column name -> qualified `table.column` ids. */
  columnsByName: Map<string, string[]>;
  /** Object or qualified column -> script ids that create it. */
  creators: Map<string, string[]>;
};

function baseColumnsByTable(scripts: readonly PackageDbScriptSource[]): Map<string, Set<string>> {
  const columns = new Map<string, Set<string>>();
  for (const script of scripts) {
    const masked = maskSqlCommentsAndStrings(script.sql);
    for (const match of masked.matchAll(CREATE_OBJECT_RE)) {
      if ((match[1] || '').toLowerCase() !== 'table') continue;
      const table = normalizeIdent(match[2] || match[3] || '');
      if (!table) continue;
      const open = skipSpace(masked, (match.index ?? 0) + match[0].length);
      if (masked[open] !== '(') continue;
      const close = matchingParen(masked, open);
      if (close < 0) continue;
      const set = columns.get(table) ?? new Set<string>();
      for (const column of columnNamesInTableBody(masked.slice(open + 1, close))) set.add(column);
      columns.set(table, set);
    }
  }
  return columns;
}

function analyzeScript(
  sql: string,
  baseColumns: ReadonlyMap<string, ReadonlySet<string>>,
): ScriptBinding {
  const creates: PackageDbCreatedObject[] = [];
  const regions: BindingRegion[] = [];
  const batches = splitSqlGoBatches(sql);
  batches.forEach((batch, batchIndex) => {
    const masked = maskSqlCommentsAndStrings(batch);
    for (const created of collectCreates(masked)) {
      if (created.kind === 'column') {
        const [table, column] = created.name.split('.');
        if (table && column && baseColumns.get(table)?.has(column)) continue;
      }
      if (!creates.some((item) => item.name === created.name && item.kind === created.kind)) {
        creates.push(created);
      }
    }
    regions.push(...splitRegions(masked, batchIndex));
    const literals = extractSqlStringLiterals(batch)
      .split('\n')
      .filter((part) => /\b(select|from|join|apply|update|insert|delete|exec)\b/i.test(part))
      .join('\n');
    if (literals.trim()) {
      regions.push({ kind: 'soft', text: literals, batchIndex, refs: [], ownsCreates: false });
    }
  });
  return { creates, hardRefs: [], softRefs: [], regions };
}

function resolveCatalog(scripts: readonly PackageDbScriptSource[]): ResolvedCatalog {
  const baseColumns = baseColumnsByTable(scripts);
  const bindings = new Map<string, ScriptBinding>();
  const creators = new Map<string, string[]>();
  for (const script of scripts) {
    const binding = analyzeScript(script.sql, baseColumns);
    bindings.set(script.id, binding);
    for (const created of binding.creates) {
      const list = creators.get(created.name) ?? [];
      if (!list.includes(script.id)) list.push(script.id);
      creators.set(created.name, list);
    }
  }

  const objectNames = [...creators.keys()].filter((name) => !name.includes('.'));
  const columnsByName = new Map<string, string[]>();
  for (const name of creators.keys()) {
    if (!name.includes('.')) continue;
    const column = name.split('.')[1]!;
    const list = columnsByName.get(column) ?? [];
    list.push(name);
    columnsByName.set(column, list);
  }

  for (const binding of bindings.values()) {
    const hard = new Set<string>();
    const soft = new Set<string>();
    for (const region of binding.regions) {
      const target = region.kind === 'soft' ? soft : hard;
      const createdHere = new Set(collectCreates(region.text).map((item) => item.name));
      const readable = withoutDropStatements(region.text);
      const regionRefs: string[] = [];
      for (const name of findWholeNameRefs(readable, objectNames)) {
        if (createdHere.has(name)) continue;
        target.add(name);
        regionRefs.push(name);
      }
      for (const [column, qualified] of columnsByName) {
        if (!columnRefPattern(column).test(readable)) continue;
        for (const name of qualified) {
          if (createdHere.has(name)) continue;
          target.add(name);
          regionRefs.push(name);
        }
      }
      region.refs = regionRefs;
    }
    binding.hardRefs = [...hard];
    binding.softRefs = [...soft];
  }

  return { bindings, columnsByName, creators };
}

function tieRank(id: string, tieBreak: readonly string[]): number {
  const index = tieBreak.indexOf(id);
  return index >= 0 ? index : tieBreak.length;
}

/**
 * True when this script creates `name` in an earlier or same batch as its first
 * reference. A duplicate creator in another file is not a prerequisite then.
 */
function createsBeforeReference(binding: ScriptBinding, name: string, kind: 'hard' | 'soft'): boolean {
  let createBatch: number | null = null;
  let useBatch: number | null = null;
  for (const region of binding.regions) {
    if (
      createBatch === null
      && region.ownsCreates
      && collectCreates(region.text).some((item) => item.name === name)
    ) {
      createBatch = region.batchIndex;
    }
    if (useBatch === null && region.kind === kind && region.refs.includes(name)) {
      useBatch = region.batchIndex;
    }
  }
  return createBatch !== null && (useBatch === null || createBatch <= useBatch);
}

function providerFor(
  name: string,
  consumerId: string,
  creators: ReadonlyMap<string, readonly string[]>,
  rankOf: (id: string) => number,
): string | null {
  const list = (creators.get(name) ?? []).filter((id) => id !== consumerId);
  if (list.length === 0) return null;
  return list
    .slice()
    .sort((left, right) => rankOf(left) - rankOf(right) || left.localeCompare(right))[0]!;
}

function uniqueEdges(edges: ReadonlyArray<readonly [string, string]>): Array<[string, string]> {
  const seen = new Set<string>();
  const unique: Array<[string, string]> = [];
  for (const [from, to] of edges) {
    if (from === to) continue;
    const key = `${from}\0${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push([from, to]);
  }
  return unique;
}

function adjacency(nodes: readonly string[], edges: ReadonlyArray<readonly [string, string]>): Map<string, string[]> {
  const graph = new Map<string, string[]>();
  for (const node of nodes) graph.set(node, []);
  for (const [from, to] of edges) {
    if (!graph.has(from) || !graph.has(to) || from === to) continue;
    const list = graph.get(from)!;
    if (!list.includes(to)) list.push(to);
  }
  return graph;
}

function reaches(graph: ReadonlyMap<string, readonly string[]>, start: string, goal: string): boolean {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node === goal) return true;
    for (const next of graph.get(node) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(next);
    }
  }
  return false;
}

function findCycle(nodes: readonly string[], graph: ReadonlyMap<string, readonly string[]>): string[] {
  const color = new Map<string, number>();
  const stack: string[] = [];

  const visit = (node: string): string[] | null => {
    color.set(node, 1);
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      if (color.get(next) === 1) {
        const start = stack.indexOf(next);
        return [...stack.slice(start), next];
      }
      if (color.get(next) !== 2) {
        const found = visit(next);
        if (found) return found;
      }
    }
    stack.pop();
    color.set(node, 2);
    return null;
  };

  for (const node of nodes) {
    if (color.get(node) === 2) continue;
    const found = visit(node);
    if (found) return found;
  }
  return [];
}

function hardEdges(
  scripts: readonly PackageDbScriptSource[],
  catalog: ResolvedCatalog,
  rankOf: (id: string) => number,
): Array<[string, string]> {
  const edges: Array<[string, string]> = [];
  for (const script of scripts) {
    const binding = catalog.bindings.get(script.id);
    if (!binding) continue;
    for (const name of binding.hardRefs) {
      if (createsBeforeReference(binding, name, 'hard')) continue;
      const provider = providerFor(name, script.id, catalog.creators, rankOf);
      if (!provider) continue;
      edges.push([provider, script.id]);
    }
  }
  return edges;
}

function packageDbInstallEdges(
  scripts: readonly PackageDbScriptSource[],
  tieBreak: readonly string[],
): { hard: Array<[string, string, string]>; soft: Array<[string, string, string]> } {
  const catalog = resolveCatalog(scripts);
  const rankOf = (id: string) => tieRank(id, tieBreak);
  const hard: Array<[string, string, string]> = [];
  const soft: Array<[string, string, string]> = [];
  for (const script of scripts) {
    const binding = catalog.bindings.get(script.id);
    if (!binding) continue;
    for (const name of binding.hardRefs) {
      if (createsBeforeReference(binding, name, 'hard')) continue;
      const provider = providerFor(name, script.id, catalog.creators, rankOf);
      if (provider) hard.push([provider, script.id, name]);
    }
    for (const name of binding.softRefs) {
      if (createsBeforeReference(binding, name, 'soft')) continue;
      const provider = providerFor(name, script.id, catalog.creators, rankOf);
      if (provider) soft.push([provider, script.id, name]);
    }
  }
  return { hard, soft };
}

/**
 * Order scripts so hard binding dependencies run first.
 * `tieBreak` is the preferred order when several scripts are ready.
 * Throws {@link PackageDbObjectOrderCycleError} when hard edges cycle.
 */
export function orderPackageDbScripts<T extends PackageDbScriptSource>(
  scripts: readonly T[],
  tieBreak: readonly string[],
): T[] {
  const catalog = resolveCatalog(scripts);
  const nodes = scripts.map((script) => script.id);
  const rankOf = (id: string) => tieRank(id, tieBreak);
  const edges = uniqueEdges(hardEdges(scripts, catalog, rankOf));
  let graph = adjacency(nodes, edges);
  const cycle = findCycle(nodes, graph);
  if (cycle.length > 0) {
    throw new PackageDbObjectOrderCycleError(cycle);
  }

  const softPairs: Array<[string, string]> = [];
  for (const script of scripts) {
    const binding = catalog.bindings.get(script.id);
    if (!binding) continue;
    for (const name of binding.softRefs) {
      if (createsBeforeReference(binding, name, 'soft')) continue;
      const provider = providerFor(name, script.id, catalog.creators, rankOf);
      if (!provider) continue;
      softPairs.push([provider, script.id]);
    }
  }
  softPairs.sort((left, right) => rankOf(left[1]) - rankOf(right[1]) || rankOf(left[0]) - rankOf(right[0]));
  const accepted: Array<[string, string]> = [...edges];
  for (const [from, to] of softPairs) {
    if (from === to || accepted.some(([left, right]) => left === from && right === to)) continue;
    if (reaches(graph, to, from)) continue;
    accepted.push([from, to]);
    graph = adjacency(nodes, accepted);
  }

  const indegree = new Map<string, number>(nodes.map((id) => [id, 0]));
  for (const [, to] of accepted) indegree.set(to, (indegree.get(to) ?? 0) + 1);
  const outgoing = adjacency(nodes, accepted);
  const ready = nodes.filter((id) => (indegree.get(id) ?? 0) === 0);
  const ordered: string[] = [];
  while (ready.length > 0) {
    ready.sort((left, right) => rankOf(left) - rankOf(right) || left.localeCompare(right));
    const next = ready.shift()!;
    ordered.push(next);
    for (const child of outgoing.get(next) ?? []) {
      const degree = (indegree.get(child) ?? 0) - 1;
      indegree.set(child, degree);
      if (degree === 0) ready.push(child);
    }
  }
  if (ordered.length !== nodes.length) {
    throw new PackageDbObjectOrderCycleError(findCycle(nodes, outgoing));
  }

  const byId = new Map(scripts.map((script) => [script.id, script]));
  return ordered.map((id) => byId.get(id)!);
}

/**
 * Hard forward references in `scripts` array order: a view, function, table,
 * ALTER column, or CHECK/DEFAULT definition uses an object that a later script creates.
 * Same-file references count when a later batch in that file creates the object.
 */
export function findPackageDbHardForwardReferences(
  scripts: readonly PackageDbScriptSource[],
): PackageDbForwardReference[] {
  const catalog = resolveCatalog(scripts);
  const position = new Map(scripts.map((script, index) => [script.id, index]));
  const rankOf = (id: string) => position.get(id) ?? Number.MAX_SAFE_INTEGER;
  const issues: PackageDbForwardReference[] = [];
  const seen = new Set<string>();

  const add = (consumerId: string, objectName: string, providerId: string) => {
    const key = `${consumerId}\0${objectName}\0${providerId}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push({ consumerId, objectName, providerId });
  };

  for (const script of scripts) {
    const binding = catalog.bindings.get(script.id);
    if (!binding) continue;
    for (const name of binding.hardRefs) {
      if (createsBeforeReference(binding, name, 'hard')) continue;
      const provider = providerFor(name, script.id, catalog.creators, rankOf);
      if (!provider) continue;
      if ((position.get(provider) ?? -1) > (position.get(script.id) ?? 0)) {
        add(script.id, name, provider);
      }
    }

    const createBatch = new Map<string, number>();
    for (const region of binding.regions) {
      if (!region.ownsCreates) continue;
      for (const created of collectCreates(region.text)) {
        if (!createBatch.has(created.name)) createBatch.set(created.name, region.batchIndex);
      }
    }
    for (const region of binding.regions) {
      if (region.kind !== 'hard') continue;
      const createdHere = new Set(collectCreates(region.text).map((item) => item.name));
      const names = findWholeNameRefs(withoutDropStatements(region.text), [...catalog.creators.keys()]);
      for (const name of names) {
        if (createdHere.has(name)) continue;
        const at = createBatch.get(name);
        if (at !== undefined && at > region.batchIndex) add(script.id, name, script.id);
      }
    }
  }

  return issues;
}
