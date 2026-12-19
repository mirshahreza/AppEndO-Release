import { describe, expect, it } from 'vitest';
import type { ChangeSet } from '../../../../shared/api/contracts/ai/agentTypes';
import {
  checkEndoApplyVerifyGate,
  computeEndoFileFingerprint,
  ENDO_APPLY_CHANGED_MESSAGE,
  ENDO_APPLY_UNKNOWN_PROPOSAL_MESSAGE,
  ENDO_APPLY_UNVERIFIED_MESSAGE,
} from '../endoVerifyGate';

const file = (path: string, content: string, id = path): ChangeSet => ({ id, kind: 'file_patch', title: path, path, content });

/** #201 — the verify gate also holds on the direct apply API. */
describe('apply-time verify gate (#201)', () => {
  const a = file('packages/demo/a.ts', 'export const a = 1;\n');
  const b = file('products/demo/b.ts', 'export const b = 2;\n');
  const issue: ChangeSet = {
    id: 'cs-issue', kind: 'github_issue', title: 'New issue', issueTitle: 'Plan', body: '# plan', labels: ['type:task'],
  };

  it('fingerprints code file patches, order-independent; plan issues are exempt', () => {
    expect(computeEndoFileFingerprint([a, b])).toBe(computeEndoFileFingerprint([b, a]));
    expect(computeEndoFileFingerprint([issue])).toBeUndefined();
    expect(computeEndoFileFingerprint([a, issue])).toBe(computeEndoFileFingerprint([a]));
  });

  it('refuses unknown, unverified and changed proposals', () => {
    const verified = computeEndoFileFingerprint([a, b]);
    expect(checkEndoApplyVerifyGate([a, b], { known: false })).toBe(ENDO_APPLY_UNKNOWN_PROPOSAL_MESSAGE);
    expect(checkEndoApplyVerifyGate([a, b], { known: true })).toBe(ENDO_APPLY_UNVERIFIED_MESSAGE);
    expect(checkEndoApplyVerifyGate([a, file('products/demo/b.ts', 'tampered')], { known: true, verifiedFingerprint: verified })).toBe(ENDO_APPLY_CHANGED_MESSAGE);
    expect(checkEndoApplyVerifyGate([a], { known: true, verifiedFingerprint: verified })).toBe(ENDO_APPLY_CHANGED_MESSAGE);
  });

  it('lets verified proposals and non-code proposals through', () => {
    expect(checkEndoApplyVerifyGate([a, b], { known: true, verifiedFingerprint: computeEndoFileFingerprint([b, a]) })).toBeNull();
    expect(checkEndoApplyVerifyGate([issue], { known: false })).toBeNull();
    expect(checkEndoApplyVerifyGate([], { known: false })).toBeNull();
  });
});
