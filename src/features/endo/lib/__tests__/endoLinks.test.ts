import { describe, expect, it } from 'vitest';
import type { ChangeSet, ProposalViolation } from '../../../../shared/api/contracts/ai/agentTypes';
import {
  buildEndoRunData,
  ENDO_CARD_MAX_LINES,
  isEndoHref,
  parseEndoHref,
  resolveEndoLinkCard,
  type EndoRunToolStep,
} from '../endoLinks';

const steps: EndoRunToolStep[] = [
  { id: 'call_read', name: 'read_file', args: { path: 'src/features/x/a.ts' }, status: 'done', result: { ok: true, summary: 'Read lines 1-40' } },
  { id: 'call_tests_1', name: 'run_tests', args: { files: ['a.test.ts'] }, status: 'done', result: { ok: false, summary: '1 failed', error: 'expected 2, got 3' } },
  { id: 'call_tests_2', name: 'run_tests', args: { files: ['a.test.ts'] }, status: 'done', result: { ok: true, summary: '12 passed' } },
  { id: 'call_tsc', name: 'verify_typecheck', args: {}, status: 'done', result: { ok: true, summary: 'No type errors in drafted files' } },
  { id: 'call_api', name: 'call_api', args: { path: '/api/vertical-product/members', method: 'GET' }, status: 'done', result: { ok: true, summary: '200 · 25 rows' } },
  { id: 'call_pkg_read', name: 'read_file', args: { path: 'packages/optional-product/src/b.ts' }, status: 'running' },
];

const changeSets: ChangeSet[] = [
  {
    id: 'cs-1',
    kind: 'file_patch',
    title: 'Update a.ts',
    path: 'packages/private-vertical/src/a.ts',
    beforeContent: 'one\ntwo\nthree\n',
    content: 'one\nTWO\nthree\nfour\n',
    diffZones: [{ startLine: 2, endLine: 2 }],
  },
  {
    id: 'cs-2',
    kind: 'file_patch',
    title: 'New file',
    path: 'packages/private-vertical/src/new.ts',
    content: 'export const x = 1;\n',
  },
];

const violations: ProposalViolation[] = [
  { id: 'v-1', severity: 'error', message: 'Platform core is read-only', ruleId: 'endo.platform-core-read-only', changeSetId: 'cs-2' },
];

const run = buildEndoRunData({ toolSteps: steps, vibeProposal: { changeSets }, vibeValidation: { violations } });

const card = (href: string) => {
  const ref = parseEndoHref(href);
  expect(ref).not.toBeNull();
  return resolveEndoLinkCard(ref!, run);
};

describe('parseEndoHref (#201 detail links)', () => {
  it('parses type and id, keeping slashes in the id', () => {
    expect(parseEndoHref('endo://file/src/core/a.ts')).toEqual({ type: 'file', id: 'src/core/a.ts', href: 'endo://file/src/core/a.ts' });
    expect(parseEndoHref(' ENDO://Test/latest ')).toMatchObject({ type: 'test', id: 'latest' });
    expect(parseEndoHref('endo://api/api%2Fvertical%2Fmembers')).toMatchObject({ type: 'api', id: 'api/vertical/members' });
  });

  it('rejects other schemes, unknown types and empty ids', () => {
    expect(parseEndoHref('https://example.com')).toBeNull();
    expect(parseEndoHref('endo://secret/x')).toBeNull();
    expect(parseEndoHref('endo://file/')).toBeNull();
    expect(parseEndoHref('endo://file')).toBeNull();
    expect(isEndoHref('javascript:alert(1)')).toBe(false);
  });
});

describe('resolveEndoLinkCard reads only the same run', () => {
  it('file link to a drafted change shows the real diff size and waits for Accept', () => {
    const result = card('endo://file/packages/private-vertical/src/a.ts');
    expect(result.found).toBe(true);
    expect(result.status).toBe('pending');
    expect(result.title).toBe('packages/private-vertical/src/a.ts');
    expect(result.lines[0]).toBe('+2 −1 lines · waiting for Accept');
    expect(result.lines).toContain('+ TWO');
  });

  it('change link by id carries its validation violation as an error', () => {
    const result = card('endo://change/cs-2');
    expect(result.status).toBe('error');
    expect(result.lines[0]).toBe('New file · 1 line');
    expect(result.lines).toContain('Platform core is read-only');
  });

  it('file link to a file only read in this run', () => {
    const result = card('endo://file/./src/features/x/a.ts');
    expect(result.found).toBe(true);
    expect(result.lines[0]).toBe('Used by read_file in this run');
  });

  it('tool link by call id or by name (newest call wins)', () => {
    expect(card('endo://tool/call_tests_1')).toMatchObject({ status: 'error', lines: ['1 failed', 'expected 2, got 3'] });
    expect(card('endo://tool/run_tests')).toMatchObject({ status: 'ok', lines: ['12 passed'] });
  });

  it('test/latest picks the newest check', () => {
    expect(card('endo://test/latest')).toMatchObject({ title: 'verify_typecheck', status: 'ok' });
  });

  it('error link resolves a violation by id or rule id, or a failed tool call', () => {
    expect(card('endo://error/v-1')).toMatchObject({ title: 'endo.platform-core-read-only', status: 'error' });
    expect(card('endo://error/endo.platform-core-read-only').found).toBe(true);
    expect(card('endo://error/call_tests_1')).toMatchObject({ status: 'error' });
    expect(card('endo://error/call_tests_2').found).toBe(false);
  });

  it('package link lists the package files changed in this run', () => {
    const result = card('endo://package/private-vertical');
    expect(result.lines[0]).toBe('2 changed files · waiting for Accept');
    expect(result.lines).toEqual(expect.arrayContaining(['src/a.ts', 'src/new.ts']));
    expect(card('endo://package/optional-product')).toMatchObject({ found: true, status: 'ok', lines: ['Read in this run: src/b.ts'] });
  });

  it('api link shows the calls that used that API', () => {
    expect(card('endo://api/api/vertical-product/members')).toMatchObject({ found: true, title: '/api/vertical-product/members', lines: ['call_api: 200 · 25 rows'] });
  });

  it('anything not in the run is marked not found (the model cannot invent card data)', () => {
    for (const href of ['endo://file/src/missing.ts', 'endo://tool/call_nope', 'endo://package/nope', 'endo://api/api/none']) {
      expect(card(href)).toMatchObject({ found: false, lines: ['Not found in this run.'] });
    }
  });

  it('keeps cards short', () => {
    const many = buildEndoRunData({
      toolSteps: [{ id: 't', name: 'run_command', status: 'done', result: { ok: false, summary: 'x'.repeat(900), error: 'y' } }],
      vibeProposal: {
        changeSets: Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, kind: 'file_patch' as const, title: '', path: `packages/p/f${i}.ts`, content: 'a' })),
      },
    });
    const pkg = resolveEndoLinkCard(parseEndoHref('endo://package/p')!, many);
    expect(pkg.lines.length).toBeLessThanOrEqual(ENDO_CARD_MAX_LINES);
    const tool = resolveEndoLinkCard(parseEndoHref('endo://tool/t')!, many);
    expect(tool.lines[0]!.length).toBeLessThanOrEqual(160);
  });
});
