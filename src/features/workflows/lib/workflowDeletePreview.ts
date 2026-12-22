import type { WorkflowDefinitionDossier } from '../types';
import type { WorkflowDeleteImpact } from '../api/workflowsApi';

export type WorkflowDeletePreview = {
  canDelete: boolean;
  hasExecutionHistory: boolean;
  instanceCount: number;
  revisionCount: number;
  nonTerminalInstanceCount: number;
  stateVersion: number;
  blockerMessage?: string;
  subflowReferencers?: Array<{ id: number; key: string }>;
};

const buildWorkflowDeletePreview = (
  dossier: WorkflowDefinitionDossier,
  stateVersion: number,
): WorkflowDeletePreview => {
  const canDelete = !dossier.definition.isPublished;

  return {
    canDelete,
    hasExecutionHistory: dossier.instanceSummary.total > 0,
    instanceCount: dossier.instanceSummary.total,
    revisionCount: dossier.revisions.length,
    nonTerminalInstanceCount: dossier.instanceSummary.nonTerminal,
    stateVersion,
    blockerMessage: canDelete
      ? undefined
      : 'Only unpublished workflows can be deleted. Unpublish this workflow first.',
  };
};

export const buildWorkflowDeletePreviewFromImpact = (impact: WorkflowDeleteImpact): WorkflowDeletePreview => ({
  canDelete: impact.canDelete,
  hasExecutionHistory: impact.hasExecutionHistory,
  instanceCount: impact.instanceCount,
  revisionCount: impact.revisionCount,
  nonTerminalInstanceCount: impact.nonTerminalInstanceCount,
  stateVersion: impact.stateVersion,
  blockerMessage: impact.blockerMessage,
  subflowReferencers: impact.subflowReferencers,
});
