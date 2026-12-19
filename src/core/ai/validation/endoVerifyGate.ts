import { createHash } from 'node:crypto';
import type { ChangeSet, ProposalViolation } from '../../../shared/api/contracts/ai/agentTypes';

/**
 * #201 phase 1 — verify is mandatory. When an EndO task finishes with file drafts that have not
 * passed verify_typecheck or run_tests since their last change, the proposal gets a blocking error,
 * so Accept stays disabled until a verified run produces the proposal.
 */
export const ENDO_VERIFY_REQUIRED_RULE_ID = 'endo.verify-required';

export const ENDO_VERIFY_REQUIRED_VIOLATION: ProposalViolation = {
  id: 'endo-verify-required',
  severity: 'error',
  ruleId: ENDO_VERIFY_REQUIRED_RULE_ID,
  message: 'These file changes were not verified: verify_typecheck or run_tests must pass after the last edit. Accept is blocked until they are verified.',
};

export const applyEndoVerifyGate = <T extends { ok: boolean; violations: ProposalViolation[] }>(
  validation: T,
  hasUnverifiedFileDrafts: boolean,
): T => {
  if (!hasUnverifiedFileDrafts) return validation;
  if (validation.violations.some((violation) => violation.ruleId === ENDO_VERIFY_REQUIRED_RULE_ID)) {
    return { ...validation, ok: false };
  }
  return { ...validation, ok: false, violations: [...validation.violations, ENDO_VERIFY_REQUIRED_VIOLATION] };
};

/**
 * #201 — the verify gate also holds at apply time (POST /api/ai/agent/apply). The orchestrator
 * stores the fingerprint of the code file patches it verified with the proposal; apply refuses
 * code file patches that are unverified, unknown (no stored proposal) or changed since verify.
 * Plan mode GitHub issues are not file patches and are exempt.
 */
type FilePatchChangeSet = Extract<ChangeSet, { kind: 'file_patch' }>;

const codeFilePatches = (changeSets: readonly ChangeSet[]): FilePatchChangeSet[] => changeSets.filter(
  (changeSet): changeSet is FilePatchChangeSet => changeSet.kind === 'file_patch',
);

/** Stable fingerprint of the code file patches (path + content, order-independent). */
export const computeEndoFileFingerprint = (changeSets: readonly ChangeSet[]): string | undefined => {
  const patches = codeFilePatches(changeSets);
  if (patches.length === 0) return undefined;
  const hash = createHash('sha256');
  [...patches]
    .sort((left, right) => left.path.localeCompare(right.path))
    .forEach((patch) => {
      hash.update(patch.path.replace(/\\/g, '/'));
      hash.update('\0');
      hash.update(patch.content);
      hash.update('\0');
    });
  return hash.digest('hex');
};

export const ENDO_APPLY_UNVERIFIED_MESSAGE = 'These file changes were not verified (verify_typecheck or run_tests must pass after the last edit). Apply is blocked; run the task again so EndO verifies them.';
export const ENDO_APPLY_UNKNOWN_PROPOSAL_MESSAGE = 'This proposal is unknown to the server (it may have restarted). File changes can only be applied from a verified EndO proposal; run the task again.';
export const ENDO_APPLY_CHANGED_MESSAGE = 'These file changes differ from what EndO verified. Apply is blocked; run the task again.';

/**
 * Returns null when apply may proceed, otherwise the refusal message.
 * `verifiedFingerprint` is what the orchestrator stored for this proposal (undefined = not verified).
 */
export const checkEndoApplyVerifyGate = (
  changeSets: readonly ChangeSet[],
  proposal: { known: boolean; verifiedFingerprint?: string },
): string | null => {
  const fingerprint = computeEndoFileFingerprint(changeSets);
  if (!fingerprint) return null;
  if (!proposal.known) return ENDO_APPLY_UNKNOWN_PROPOSAL_MESSAGE;
  if (!proposal.verifiedFingerprint) return ENDO_APPLY_UNVERIFIED_MESSAGE;
  if (proposal.verifiedFingerprint !== fingerprint) return ENDO_APPLY_CHANGED_MESSAGE;
  return null;
};
