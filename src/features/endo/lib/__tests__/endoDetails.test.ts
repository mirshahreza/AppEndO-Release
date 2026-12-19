import { describe, expect, it } from 'vitest';
import type { ChangeSet, ProposalViolation } from '../../../../shared/api/contracts/ai/agentTypes';
import { buildEndoFullDiff, resolveEndoLinkDetails } from '../endoDetails';
import { buildEndoRunData, parseEndoHref, type EndoRunToolStep } from '../endoLinks';

const before = Array.from({ length: 20 }, (_, index) => `line ${index + 1}`).join('\n');
const after = before.replace('line 10', 'line ten').concat('\nline 21');

const changeSets = [
  { kind: 'file_patch', id: 'cs1', title: 'Edit a', path: 'packages/demo/a.ts', beforeContent: before, content: after },
] as unknown as ChangeSet[];
const violations: ProposalViolation[] = [{ id: 'v1', severity: 'error', ruleId: 'endo.verify-required', message: 'Not verified', changeSetId: 'cs1' }];
const steps: EndoRunToolStep[] = [
  { id: 'c1', name: 'read_file', args: { path: 'packages/demo/a.ts' }, status: 'done', result: { ok: true, summary: 'Read 20 lines' } },
  {
    id: 'c2',
    name: 'run_command',
    args: { command: 'related-tests' },
    status: 'done',
    result: { ok: false, summary: 'related-tests failed', error: 'command_failed', data: { command: 'related-tests', exitCode: 1, output: 'FAIL a.test.ts\n  expected 1 to be 2' } },
  },
];
const run = buildEndoRunData({ toolSteps: steps, vibeProposal: { changeSets }, vibeValidation: { violations } });
const ref = (href: string) => parseEndoHref(href)!;

describe('buildEndoFullDiff (#201 phase 1)', () => {
  it('produces a real line diff with collapsed context and line numbers', () => {
    const diff = buildEndoFullDiff(before, after);
    expect(diff.added).toBe(2);
    expect(diff.removed).toBe(1);
    expect(diff.lines.find((line) => line.kind === 'remove')).toMatchObject({ text: 'line 10', oldLine: 10 });
    expect(diff.lines.find((line) => line.kind === 'add')).toMatchObject({ text: 'line ten', newLine: 10 });
    expect(diff.lines[0]).toMatchObject({ kind: 'skip', text: '6 unchanged lines' });
    expect(diff.lines.filter((line) => line.kind === 'same').length).toBeLessThanOrEqual(12);
  });

  it('a new file is all additions', () => {
    expect(buildEndoFullDiff('', 'a\nb\n')).toMatchObject({ added: 2, removed: 0 });
  });
});

describe('resolveEndoLinkDetails (#201 phase 1)', () => {
  it('file links show the change, the full diff, the tools that touched it and the run log', () => {
    const details = resolveEndoLinkDetails(ref('endo://file/packages/demo/a.ts'), run);
    expect(details.found).toBe(true);
    const kinds = details.sections.map((section) => section.kind);
    expect(kinds).toContain('diff');
    expect(kinds[kinds.length - 1]).toBe('log');
    const facts = details.sections.find((section) => section.kind === 'facts' && section.title === 'Change');
    expect(JSON.stringify(facts)).toContain('Not verified');
    const log = details.sections.find((section) => section.kind === 'log');
    expect(log && log.kind === 'log' && log.entries.find((entry) => entry.current)?.id).toBe('c1');
  });

  it('tool links show the full output, not just the summary', () => {
    const details = resolveEndoLinkDetails(ref('endo://tool/c2'), run);
    const output = details.sections.find((section) => section.kind === 'output' && section.title === 'Output');
    expect(output && output.kind === 'output' && output.text).toBe('FAIL a.test.ts\n  expected 1 to be 2');
    const data = details.sections.find((section) => section.kind === 'output' && section.title === 'Result data');
    expect(data && data.kind === 'output' && data.text).toContain('"exitCode": 1');
    expect(details.status).toBe('error');
  });

  it('test/latest resolves the newest verify step; errors link to their change diff', () => {
    expect(resolveEndoLinkDetails(ref('endo://test/latest'), run).title).toBe('run_command');
    const error = resolveEndoLinkDetails(ref('endo://error/endo.verify-required'), run);
    expect(error.sections.some((section) => section.kind === 'diff')).toBe(true);
  });

  it('ids that are not in the run are reported as not found, with no invented content', () => {
    const details = resolveEndoLinkDetails(ref('endo://file/src/none.ts'), run);
    expect(details.found).toBe(false);
    expect(details.sections.every((section) => section.kind === 'log')).toBe(true);
  });

  it('caps very large output', () => {
    const big = buildEndoRunData({ toolSteps: [{ id: 'x', name: 'run_tests', args: {}, status: 'done', result: { ok: true, summary: 's', data: { output: 'y'.repeat(250_000) } } }] });
    const output = resolveEndoLinkDetails(ref('endo://tool/x'), big).sections.find((section) => section.kind === 'output');
    expect(output && output.kind === 'output' && output.truncated).toBe(true);
  });
});
