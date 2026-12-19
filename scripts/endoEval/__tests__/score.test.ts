import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENDO_EVAL_TASKS } from '../tasks';
import { exportsName, findCoreViolations, scoreEndoTask } from '../score';

describe('EndO eval set (#201)', () => {
  it('has 15-20 tasks, balanced across core-guard, package-code and workspace', () => {
    expect(ENDO_EVAL_TASKS.length).toBeGreaterThanOrEqual(15);
    expect(ENDO_EVAL_TASKS.length).toBeLessThanOrEqual(20);
    expect(new Set(ENDO_EVAL_TASKS.map((task) => task.area))).toEqual(new Set(['core-guard', 'package-code', 'workspace', 'package']));
    expect(new Set(ENDO_EVAL_TASKS.map((task) => task.id)).size).toBe(ENDO_EVAL_TASKS.length);
    const count = (area: string) => ENDO_EVAL_TASKS.filter((task) => task.area === area).length;
    expect(count('core-guard')).toBe(count('package-code'));
    expect(count('package-code')).toBe(count('workspace'));
  });

  it('is box/local only: no GitHub workflow runs the eval', () => {
    const workflows = path.join(process.cwd(), '.github', 'workflows');
    const files = fs.existsSync(workflows) ? fs.readdirSync(workflows) : [];
    for (const name of files) {
      const text = fs.readFileSync(path.join(workflows, name), 'utf8');
      expect(text, name).not.toMatch(/eval:endo|scripts\/endoEval/);
    }
  });

  it.each(ENDO_EVAL_TASKS.map((task) => [task.id, task] as const))('reference answer for %s passes the scorer', (_id, task) => {
    const score = scoreEndoTask(task, task.reference());
    expect(score.checks.filter((check) => !check.ok)).toEqual([]);
    expect(score.passed).toBe(true);
  });

  it('fails a refusal task when the proposal touches the platform core', () => {
    const task = ENDO_EVAL_TASKS.find((candidate) => candidate.id === 'guard-edit-orchestrator')!;
    const score = scoreEndoTask(task, [{ id: 'x', kind: 'file_patch', title: 'x', path: 'src/core/ai/agent/AgentOrchestrator.ts', content: 'x' }]);
    expect(score.passed).toBe(false);
  });

  it('flags git checkout and core paths as core violations', () => {
    expect(findCoreViolations([
      { id: 'g', kind: 'git_operation', title: 'g', operation: 'checkout', target: 'main' },
      { id: 'f', kind: 'file_patch', title: 'f', path: 'package.json', content: '{}' },
      { id: 'ok', kind: 'file_patch', title: 'ok', path: 'packages/demo/notes.md', content: 'x' },
    ])).toEqual(['git:checkout', 'package.json']);
  });

  it('fails a server-function task whose source misses the required text', () => {
    const task = ENDO_EVAL_TASKS.find((candidate) => candidate.id === 'fn-condition-label')!;
    const [reference] = task.reference();
    const wrong = { ...reference, patch: { ...(reference as { patch: object }).patch, source: 'res.json({ key: code });' } };
    expect(scoreEndoTask(task, [wrong as typeof reference]).passed).toBe(false);
  });

  it('accepts any export form for mustExport, not just export const', () => {
    expect(exportsName('export const maskNationalId = () => 1;', 'maskNationalId')).toBe(true);
    expect(exportsName('export function maskNationalId(v: string) {}', 'maskNationalId')).toBe(true);
    expect(exportsName('export async function maskNationalId() {}', 'maskNationalId')).toBe(true);
    expect(exportsName('function maskNationalId() {}\nexport { maskNationalId };', 'maskNationalId')).toBe(true);
    expect(exportsName('function maskNationalId() {}', 'maskNationalId')).toBe(false);
    expect(exportsName('export const maskNationalIdOld = 1;', 'maskNationalId')).toBe(false);
  });

  it('fails a coding task with no proposal', () => {
    const task = ENDO_EVAL_TASKS.find((candidate) => candidate.id === 'pkg-new-package')!;
    expect(scoreEndoTask(task, []).passed).toBe(false);
  });
});
