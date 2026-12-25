/**
 * Every request that leaves the server goes through `src/server/http/safeFetch.ts` (issue #327, S7).
 * A raw `fetch`, `http.request`, `net.connect` or another HTTP client fails here unless its file is
 * listed below with a reason and its exact number of uses.
 *
 * Only add a file when the address is a constant, or when only an ADMIN sets it and it is meant to be
 * internal. An address that a builder, a package, an assistant or a remote server can choose never qualifies.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');
const SCANNED = ['src/server', 'src/core'];

type Allowed = { uses: number; reason: string };

const ALLOWED: Readonly<Record<string, Allowed>> = {
  'src/server/http/safeFetch.ts': { uses: 2, reason: 'The guard itself: undici for the pinned fetch, and fetchOwnServer for calls to this server.' },
  'src/server/http/guardedForwardProxy.ts': { uses: 2, reason: 'Connects with the guarded lookup for the headless browser.' },
  'src/server/services/http-connections/outboundHttpCall.ts': { uses: 1, reason: 'GET with a body, which fetch refuses; uses the guarded lookup.' },
  'src/server/utils/devViteChild.ts': { uses: 4, reason: 'Development only: proxies to the Vite child process on loopback.' },
  'src/server/utils/dataSourceConnectivity.ts': { uses: 1, reason: 'The OLAP bridge is a data source that an ADMIN configures, usually internal.' },
  'src/server/services/data-api/pivotExecute.ts': { uses: 1, reason: 'The OLAP bridge is a data source that an ADMIN configures, usually internal.' },
  'src/server/services/package-updates/packageUpdates.service.ts': { uses: 1, reason: 'The catalog address is an ADMIN setting, may be an internal mirror, and its content is signed.' },
  'src/server/services/platform-git/githubIssues.ts': { uses: 1, reason: 'Constant GitHub API address.' },
  'src/core/ai/providers/providerUtils.ts': { uses: 1, reason: 'Model address set by an ADMIN; Ollama and other local models are internal on purpose.' },
  'src/core/ai/aiSdk/aiSdkProviders.ts': { uses: 3, reason: 'Model address set by an ADMIN; Ollama and other local models are internal on purpose.' },
  'src/core/system-extensions/identity-providers/github-oauth/adapter.ts': { uses: 4, reason: 'Constant GitHub addresses.' },
  'src/core/system-extensions/identity-providers/google-oauth/adapter.ts': { uses: 3, reason: 'Constant Google addresses.' },
  'src/core/culture/builtinTranslationLoader.ts': { uses: 1, reason: 'Runs in the browser and reads its own origin.' },
};

const HTTP_CLIENT_MODULES = new Set(['undici', 'axios', 'got', 'node-fetch', 'superagent', 'request', 'ky', 'needle', 'follow-redirects']);
const CONNECT_CALLS = new Set(['http.request', 'http.get', 'https.request', 'https.get', 'http2.connect', 'net.connect', 'net.createConnection', 'tls.connect']);
const GLOBAL_OBJECTS = new Set(['globalThis', 'global', 'window', 'self']);
const NETWORK_MODULES = /^(node:)?(http|https|http2|net|tls)$/;
const CONNECT_NAMES = new Set(['request', 'get', 'connect', 'createConnection']);
const PREFILTER = /\bfetch\b|undici|axios|\bgot\b|node-fetch|superagent|needle|follow-redirects|\bky\b|['"](node:)?(http|https|http2|net|tls)['"]/;

type AstNode = { type: string; [key: string]: unknown };
const isNode = (value: unknown): value is AstNode => typeof (value as AstNode | null)?.type === 'string';
const nameOf = (value: unknown): string => (isNode(value) && value.type === 'Identifier' ? String(value.name) : '');
const stringOf = (value: unknown): string => (isNode(value) && value.type === 'StringLiteral' ? String(value.value) : '');

const TYPE_PARENTS = new Set(['TSTypeQuery', 'TSPropertySignature', 'TSMethodSignature', 'TSQualifiedName', 'TSTypeReference']);
/** Under these a name is declared or only labels something; the global is not used. */
const DECLARING_KEYS: Readonly<Record<string, readonly string[]>> = {
  ObjectProperty: ['key'], ObjectMethod: ['key', 'params'], ClassMethod: ['key', 'params'], ClassProperty: ['key'],
  VariableDeclarator: ['id'], FunctionDeclaration: ['id', 'params'], FunctionExpression: ['id', 'params'],
  ArrowFunctionExpression: ['params'], ImportSpecifier: ['imported', 'local'], ImportDefaultSpecifier: ['local'],
  ExportSpecifier: ['exported', 'local'], TSParameterProperty: ['parameter'], LabeledStatement: ['label'],
};

/** Counts raw network uses in one source file. Text in strings and comments, and types, do not count. */
const countRawNetworkUses = (source: string, jsx = false): number => {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'decorators', ...(jsx ? ['jsx' as const] : [])] });
  let uses = 0;

  const isRawFetch = (parent: AstNode, key: string, inPattern: boolean): boolean => {
    if (TYPE_PARENTS.has(parent.type)) return false;
    if (/^(Optional)?MemberExpression$/.test(parent.type) && key === 'property' && !parent.computed) {
      return GLOBAL_OBJECTS.has(nameOf(parent.object));
    }
    if (parent.type === 'ObjectProperty' && key === 'value') return !inPattern;
    return !DECLARING_KEYS[parent.type]?.includes(key);
  };

  const visit = (node: AstNode, inPattern: boolean): void => {
    if (node.type === 'ImportDeclaration' && node.importKind !== 'type') {
      const moduleName = stringOf(node.source);
      if (HTTP_CLIENT_MODULES.has(moduleName)) uses += 1;
      else if (NETWORK_MODULES.test(moduleName)) {
        uses += (node.specifiers as AstNode[]).filter((item) => (
          item.type === 'ImportSpecifier' && item.importKind !== 'type' && CONNECT_NAMES.has(nameOf(item.imported))
        )).length;
      }
    }
    if (node.type === 'CallExpression' || node.type === 'ImportExpression') {
      const callee = isNode(node.callee) ? node.callee : null;
      if (callee?.type === 'MemberExpression' && !callee.computed) {
        const call = `${nameOf(callee.object)}.${nameOf(callee.property)}`;
        // `transport` is the usual name for "http or https".
        if (CONNECT_CALLS.has(call) || call === 'transport.request' || call === 'transport.get') uses += 1;
      }
      const loaded = callee?.type === 'Import' || nameOf(callee) === 'require' ? (node.arguments as unknown[])[0] : node.source;
      if (HTTP_CLIENT_MODULES.has(stringOf(loaded))) uses += 1;
    }
    const pattern = node.type === 'ObjectPattern' || (inPattern && node.type === 'ObjectProperty');
    for (const [key, value] of Object.entries(node)) {
      if (key === 'loc' || key.endsWith('Comments')) continue;
      for (const child of Array.isArray(value) ? value : [value]) {
        if (!isNode(child)) continue;
        if (nameOf(child) === 'fetch' && isRawFetch(node, key, pattern)) uses += 1;
        visit(child, pattern);
      }
    }
  };
  visit(ast.program as unknown as AstNode, false);
  return uses;
};

const sourceFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === '__tests__' || entry.name === 'node_modules' ? [] : sourceFiles(full);
  return /\.(ts|tsx|mts|js|mjs|cjs)$/.test(entry.name) && !/\.(test|spec|d)\.[a-z]+$/.test(entry.name) ? [full] : [];
});

describe('outbound requests go through the guard', () => {
  it('has no raw network call outside the allow list', () => {
    const found: Record<string, number> = {};
    for (const file of SCANNED.flatMap((dir) => sourceFiles(path.join(ROOT, dir)))) {
      const source = fs.readFileSync(file, 'utf8');
      if (!PREFILTER.test(source)) continue;
      const uses = countRawNetworkUses(source, file.endsWith('x'));
      if (uses > 0) found[path.relative(ROOT, file).replaceAll('\\', '/')] = uses;
    }
    const allowed = Object.fromEntries(Object.entries(ALLOWED).map(([file, { uses }]) => [file, uses]));
    expect(found, 'Use safeFetch or createSsrfGuardedFetch, or read the note at the top of this file.').toEqual(allowed);
  }, 60_000);

  it.each([
    ['await fetch(url)', 1],
    ['const f = deps.fetchImpl ?? fetch;', 1],
    ['globalThis.fetch(url)', 1],
    ['run({ fetch })', 1],
    ["import http from 'node:http'; http.request(url)", 1],
    ["import { request } from 'node:https';", 1],
    ["import { request } from 'undici';", 1],
    ["await import('axios')", 1],
    ['network.fetch(url)', 0],
    ['const { fetch: guarded } = network; const call = (fetch: string) => null;', 0],
    ['type A = typeof fetch; const b: { fetch: typeof fetch } = { fetch: guarded };', 0],
    ['const page = `<script>fetch("/x")</script>`; // fetch(url)', 0],
  ])('reads %s as %i use(s)', (source, uses) => {
    expect(countRawNetworkUses(source)).toBe(uses);
  });
});
