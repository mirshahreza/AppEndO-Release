import { describe, expect, it } from 'vitest';
import { summarizeWorkspaceMutationDiff } from '../workspaceDiffScaffold';

describe('workspaceDiffScaffold', () => {
  it('summarizes isolated workspace mutation paths', () => {
    const summary = summarizeWorkspaceMutationDiff([
      'endo/ws/cs-1/workspace/server-functions/custom/demo.ts',
      'endo/ws/cs-1/workspace/designer/layouts/page.json',
    ]);

    expect(summary.addedCount).toBe(2);
    expect(summary.previewPaths).toHaveLength(2);
    expect(summary.isolatedPrefix).toBe('endo/ws/cs-1');
  });
});
