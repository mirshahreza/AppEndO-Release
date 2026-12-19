import { describe, expect, it } from 'vitest';
import {
  clearAgentDrafts,
  listAgentDrafts,
  putAgentDraft,
  releaseAgentDraftScope,
  runWithAgentDraftScope,
} from '../agentDraftStore';

const fileDraft = (id: string, path: string) => ({
  kind: 'file_patch' as const,
  id,
  path,
  content: id,
});

describe('agent draft store scopes (#201)', () => {
  it('keeps drafts of concurrent runs apart', async () => {
    const runA = runWithAgentDraftScope('run-a', async () => {
      putAgentDraft(fileDraft('a1', 'packages/demo/a.ts'));
      await new Promise((resolve) => setTimeout(resolve, 5));
      return listAgentDrafts().map((draft) => draft.id);
    });
    const runB = runWithAgentDraftScope('run-b', async () => {
      putAgentDraft(fileDraft('b1', 'packages/demo/b.ts'));
      await new Promise((resolve) => setTimeout(resolve, 1));
      return listAgentDrafts().map((draft) => draft.id);
    });
    expect(await runA).toEqual(['a1']);
    expect(await runB).toEqual(['b1']);
    releaseAgentDraftScope('run-a');
    releaseAgentDraftScope('run-b');
  });

  it('clearing one run does not clear another run', () => {
    runWithAgentDraftScope('run-c', () => putAgentDraft(fileDraft('c1', 'packages/demo/c.ts')));
    runWithAgentDraftScope('run-d', () => clearAgentDrafts());
    expect(runWithAgentDraftScope('run-c', () => listAgentDrafts().map((draft) => draft.id))).toEqual(['c1']);
    releaseAgentDraftScope('run-c');
    releaseAgentDraftScope('run-d');
  });

  it('run drafts are invisible outside the run', () => {
    clearAgentDrafts();
    runWithAgentDraftScope('run-e', () => putAgentDraft(fileDraft('e1', 'packages/demo/e.ts')));
    expect(listAgentDrafts()).toEqual([]);
    releaseAgentDraftScope('run-e');
  });
});
