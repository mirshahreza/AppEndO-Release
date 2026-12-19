import type { ChangeSet } from '../api/contracts/ai/agentTypes';

const PROPOSAL_CONFIRM_PATTERNS: RegExp[] = [
  /^(yes|yep|ok|okay|confirm|apply|approve|go ahead|do it|create it|ship it)\.?$/i,
  /^(confirm|apply)(\s+(it|now|changes?))?\.?$/i,
];

/** User is confirming a pending vibe proposal — not starting a new task. */
export const detectProposalConfirmIntent = (text: string): boolean => {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 80) return false;
  return PROPOSAL_CONFIRM_PATTERNS.some((pattern) => pattern.test(trimmed));
};

type PendingVibeProposal = {
  messageIndex: number;
  proposal: { proposalId: string; changeSets: ChangeSet[] };
};

export const findPendingVibeProposal = (
  messages: Array<{ role: string; vibeProposal?: { proposalId: string; changeSets: ChangeSet[] }; vibeApplied?: boolean }>,
): PendingVibeProposal | null => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== 'assistant' || !message.vibeProposal || message.vibeApplied) {
      continue;
    }
    return { messageIndex: index, proposal: message.vibeProposal };
  }
  return null;
};

export const proposalHasValidationErrors = (
  validation?: { violations: Array<{ severity: string }> },
): boolean => validation?.violations.some((violation) => violation.severity === 'error') ?? false;

/** A server function change set that edits an existing function (`patch.operation: 'update'`). */
const isServerFunctionUpdate = (changeSet: ChangeSet | undefined): boolean => (
  changeSet?.kind === 'function_source_patch'
  && Boolean(changeSet.patch)
  && typeof changeSet.patch === 'object'
  && (changeSet.patch as { operation?: unknown }).operation === 'update'
);

/**
 * `busy` is true only on the card whose apply is running; an applied card keeps its
 * applied label even while another card applies.
 */
export const getProposalConfirmLabel = (
  changeSets: ChangeSet[],
  options?: { applied?: boolean; busy?: boolean },
): string => {
  const onlyFunction = changeSets.length === 1 && changeSets[0]?.kind === 'function_source_patch';
  const functionUpdate = onlyFunction && isServerFunctionUpdate(changeSets[0]);
  if (options?.applied) {
    if (onlyFunction) {
      return functionUpdate ? 'Updated' : 'Created';
    }
    if (changeSets.length === 1 && changeSets[0]?.kind === 'component_layout_patch') {
      return 'Created';
    }
    return 'Applied';
  }
  if (options?.busy) {
    if (onlyFunction) {
      return functionUpdate ? 'Updating…' : 'Creating…';
    }
    return 'Applying…';
  }

  if (changeSets.length === 1) {
    const only = changeSets[0];
    switch (only?.kind) {
      case 'function_source_patch':
        return functionUpdate ? 'Update function' : 'Create function';
      case 'component_layout_patch':
        return 'Create layout';
      case 'file_patch':
        return 'Apply changes';
      case 'git_operation':
        return 'Run git command';
      case 'github_issue':
        return only.issueNumber !== undefined ? 'Update issue' : 'Create issue';
      default:
        return 'Confirm';
    }
  }

  return `Apply ${changeSets.length} changes`;
};

export const getProposalPanelTitle = (changeSets: ChangeSet[]): string => {
  if (changeSets.length === 1 && changeSets[0]?.kind === 'function_source_patch') {
    return isServerFunctionUpdate(changeSets[0]) ? 'Edit server function' : 'New server function';
  }
  if (changeSets.length === 1 && changeSets[0]?.kind === 'component_layout_patch') {
    return 'New component layout';
  }
  return `Proposed changes (${changeSets.length})`;
};
