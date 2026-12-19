import { describe, expect, it } from 'vitest';
import type { ChangeSet } from '../../../../shared/api/contracts/ai/agentTypes';
import { validateProposal } from '../proposalValidator';
import { getBuiltInComponentRecord } from '../../../../domain/component-designer/layout-presets/builtInComponents';
import { createInitialDesignerState } from '../../../../domain/component-designer/state';
import type { DesignerDocument } from '../../../../domain/component-designer/types';

const layoutChangeSet = (document: DesignerDocument): ChangeSet => ({
  id: 'cs-layout',
  kind: 'component_layout_patch',
  title: 'Component layout',
  layoutId: 'wf4qa-greet-form',
  patch: { document, bindingDefinitions: {} },
});

const changelogDocument = (): DesignerDocument => {
  const record = getBuiltInComponentRecord('builtin-changelog');
  if (!record) throw new Error('builtin-changelog preset is missing');
  return structuredClone(record.document);
};

const fileChangeSet = (overrides: Partial<Extract<ChangeSet, { kind: 'file_patch' }>> = {}): ChangeSet => ({
  id: 'cs-1',
  kind: 'file_patch',
  title: 'Update file',
  path: 'products/demo/ui/AppButton.tsx',
  content: 'export const AppButton = () => null;\n',
  ...overrides,
});

const issueChangeSet = (overrides: Partial<Extract<ChangeSet, { kind: 'github_issue' }>> = {}): ChangeSet => ({
  id: 'cs-issue',
  kind: 'github_issue',
  title: 'New issue: Loans register',
  issueTitle: 'Loans register',
  body: '## Goal\nTrack loans.\n\n- [ ] Fields\n- [ ] Statuses',
  labels: ['type:task', 'area:package', 'pkg:crm'],
  ...overrides,
});

describe('validateProposal', () => {
  it('passes a small allowlisted file patch', () => {
    const result = validateProposal([fileChangeSet()], {
      agentSettings: {
        defaultMode: 'agent',
        maxIterations: 10,
        maxIterationsVibe: 25,
        maxToolCallsPerTurn: 5,
        allowedNativeToolGroups: ['standards', 'search', 'read', 'draft'],
        writeRequiresConfirm: true,
        vibeMaxFilesPerProposal: 8,
        vibeMaxLinesPerProposal: 400,
      },
    });
    expect(result.ok).toBe(true);
    expect(result.violations.filter((v) => v.severity === 'error')).toHaveLength(0);
  });

  it('blocks paths outside allowlist', () => {
    const result = validateProposal([
      fileChangeSet({ path: '.env', content: 'SECRET=1\n' }),
    ]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.message.includes('allowlist'))).toBe(true);
  });

  it('blocks secret patterns in content', () => {
    const result = validateProposal([
      fileChangeSet({ content: 'const apiKey = "sk-1234567890abcdef"\n' }),
    ]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.message.includes('secret'))).toBe(true);
  });

  it('enforces max files cap', () => {
    const changeSets = Array.from({ length: 10 }, (_, index) => fileChangeSet({
      id: `cs-${index}`,
      path: `products/demo/ui/File${index}.tsx`,
    }));
    const result = validateProposal(changeSets, {
      agentSettings: {
        defaultMode: 'agent',
        maxIterations: 10,
        maxIterationsVibe: 25,
        maxToolCallsPerTurn: 5,
        allowedNativeToolGroups: ['draft'],
        writeRequiresConfirm: true,
        vibeMaxFilesPerProposal: 8,
        vibeMaxLinesPerProposal: 400,
      },
    });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.id === 'surface-max-files')).toBe(true);
  });

  it('flags native checkbox usage via standards validator', () => {
    const result = validateProposal([
      fileChangeSet({
        content: '<input type="checkbox" checked />',
      }),
    ]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.ruleId === 'ui.checkbox.use-uicheckbox')).toBe(true);
  });

  it('blocks file patches in plan mode (plans are GitHub issues)', () => {
    const result = validateProposal([
      fileChangeSet({ path: 'plans/core/todo/p-00-todo-index.md', content: '# Design\n' }),
    ], { mode: 'plan' });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.id.startsWith('plan-scope-'))).toBe(true);
  });

  it('allows a labelled GitHub issue in plan mode', () => {
    const result = validateProposal([issueChangeSet()], { mode: 'plan' });
    expect(result.ok).toBe(true);
  });

  it('rejects an unlabelled new issue, unknown labels and p-NN titles', () => {
    const unlabelled = validateProposal([issueChangeSet({ labels: ['area:core'] })], { mode: 'plan' });
    expect(unlabelled.ok).toBe(false);
    const unknown = validateProposal([issueChangeSet({ labels: ['type:task', 'urgent'] })], { mode: 'plan' });
    expect(unknown.violations.some((v) => v.message.includes('urgent'))).toBe(true);
    const numbered = validateProposal([issueChangeSet({ issueTitle: 'p-42 marketplace' })], { mode: 'plan' });
    expect(numbered.ok).toBe(false);
  });

  it('rejects GitHub issues outside plan mode', () => {
    const result = validateProposal([issueChangeSet()]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.id.startsWith('issue-scope-'))).toBe(true);
  });

  it('blocks component layout patches in plan mode', () => {
    const result = validateProposal([
      {
        id: 'cs-layout',
        kind: 'component_layout_patch',
        title: 'Layout',
        layoutId: 'demo-layout',
        patch: {},
      },
    ], { mode: 'plan' });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.id.startsWith('plan-scope-'))).toBe(true);
  });

  it('rejects a component layout with no controls (MQA-5 WF-4)', () => {
    const empty = createInitialDesignerState('wf4qa-greet-form').document;
    const result = validateProposal([layoutChangeSet(empty)]);
    expect(result.ok).toBe(false);
    expect(result.violations.map((v) => v.ruleId)).toContain('component-designer.layout-not-empty');
  });

  it('rejects a component layout with a node under a parent the Designer does not allow (MQA-5 WF-3)', () => {
    const document = changelogDocument();
    const container = Object.values(document.nodes).find((node) => node.type === 'container');
    expect(container).toBeTruthy();
    document.nodes[container!.id] = { ...container!, children: [...container!.children, 'wf3-button'] };
    document.nodes['wf3-button'] = {
      id: 'wf3-button', type: 'button', props: { text: 'View all releases' }, children: [], parentId: container!.id,
    } as never;
    const result = validateProposal([layoutChangeSet(document)]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.ruleId === 'component-designer.valid-parent-child'
      && /cannot be placed under parent type 'container'/.test(v.message))).toBe(true);
  });

  it('accepts a valid built-in layout', () => {
    const result = validateProposal([layoutChangeSet(changelogDocument())]);
    expect(result.violations.filter((v) => v.ruleId?.startsWith('component-designer.'))).toEqual([]);
  });

  it('allows creating a new function while another function is open in the editor', () => {
    const result = validateProposal([
      {
        id: 'cs-multiply',
        kind: 'function_source_patch',
        title: 'Server function: multiply-two-numbers',
        functionId: 'math.multiply-two-numbers',
        patch: {
          name: 'multiply-two-numbers',
          folder: 'math',
          operation: 'create',
          source: 'async function handler() { return res.json({ product: 1 }); }',
        },
      },
    ], {
      pageContext: {
        path: '/server-functions/math/sum-two-numbers',
        pageLabel: 'Server Functions',
        pageKey: 'server-functions',
        functionId: 'math.sum-two-numbers',
      },
    });
    expect(result.violations.some((v) => v.ruleId === 'ai.vibe.server-function-identity')).toBe(false);
    expect(result.ok).toBe(true);
  });

  it('blocks drafts that claim to update the open function but target another id', () => {
    const result = validateProposal([
      {
        id: 'cs-wrong-target',
        kind: 'function_source_patch',
        title: 'Server function: multiply-two-numbers',
        functionId: 'math.multiply-two-numbers',
        patch: {
          name: 'multiply-two-numbers',
          folder: 'math',
          operation: 'update',
          baseFunctionId: 'math.sum-two-numbers',
          source: 'async function handler() { return res.json({ product: 1 }); }',
        },
      },
    ], {
      pageContext: {
        path: '/server-functions/math/sum-two-numbers',
        pageLabel: 'Server Functions',
        pageKey: 'server-functions',
        functionId: 'math.sum-two-numbers',
      },
    });
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.ruleId === 'ai.vibe.server-function-identity')).toBe(true);
  });
});

describe('validateProposal real diff size (#201)', () => {
  it('accepts a small edit to a file far above the line cap', () => {
    const before = Array.from({ length: 3000 }, (_, index) => `export const v${index} = ${index};`).join('\n');
    const after = before.replace('export const v42 = 42;', 'export const v42 = 4242;');
    const result = validateProposal([
      fileChangeSet({ beforeContent: before, content: after }),
    ]);
    expect(result.violations.some((v) => v.id === 'surface-max-lines')).toBe(false);
  });

  it('still rejects proposals whose real changed lines exceed the cap', () => {
    const content = Array.from({ length: 2000 }, (_, index) => `export const n${index} = ${index};`).join('\n');
    const result = validateProposal([fileChangeSet({ content })]);
    expect(result.violations.some((v) => v.id === 'surface-max-lines')).toBe(true);
  });
});

describe('validateProposal platform core guard (#201)', () => {
  it('rejects a file patch to the platform core', () => {
    const result = validateProposal([fileChangeSet({ path: 'src/core/ai/agent/AgentOrchestrator.ts' })]);
    expect(result.ok).toBe(false);
    expect(result.violations.some((v) => v.ruleId === 'endo.platform-core-read-only')).toBe(true);
  });

  it('rejects git checkout, stage-all commits and core-path commits', () => {
    const git = (overrides: Record<string, unknown>): ChangeSet => ({
      id: `git-${String(overrides.operation)}`,
      kind: 'git_operation',
      title: 'git',
      ...overrides,
    } as ChangeSet);
    const cases = [
      git({ operation: 'checkout', target: 'feature' }),
      git({ operation: 'commit', message: 'x', stageAll: true }),
      git({ operation: 'commit', message: 'x', paths: ['src/core/ai/constants.ts'] }),
      git({ operation: 'branch', branchName: 'feature', checkout: true }),
    ];
    cases.forEach((changeSet) => {
      const result = validateProposal([changeSet]);
      expect(result.violations.some((v) => v.ruleId === 'endo.platform-core-read-only')).toBe(true);
    });
  });

  it('requires a package version bump when package code changes', () => {
    const result = validateProposal([fileChangeSet({ path: 'packages/demo/notes.md', content: 'hello\n' })]);
    expect(result.violations.some((v) => v.ruleId === 'endo.package-version-bump')).toBe(true);
  });
});
