import React, { memo, useMemo } from 'react';
import type { ProposalRejectReasonTag } from '../../shared/api/contracts/ai/proposalOutcomeTypes';
import type { DiffZone } from '../../shared/lib/endo/diffZones';
import { ChatMessageRow } from './ChatMessageRow';
import type { ChatMessage } from './endoPanelTypes';

type RowProps = React.ComponentProps<typeof ChatMessageRow>;

/** What the rows of the panel can do. The object must keep its identity while the panel renders. */
export type EndoPanelRowActions = {
  onVibeConfirm: (messageIndex: number) => void;
  onVibeReject: (messageIndex: number, reasonTag?: ProposalRejectReasonTag) => void;
  onRevertProposalZone: (messageIndex: number, changeSetId: string, zone: DiffZone) => void;
  onDesignerHandoff: NonNullable<RowProps['onDesignerHandoff']>;
} & Required<Pick<RowProps,
  | 'onEdit' | 'onConfirmAction' | 'onApproveSemanticPlan' | 'onRepairRevisionExecute'
  | 'onContinueAgentTurn' | 'onClarifyingReply' | 'onOpenFormOffer' | 'onStartGrantedTask'>>;

type EndoPanelMessageRowProps = Pick<RowProps,
  | 'messageIndex' | 'isLastMessage' | 'isProcessing' | 'galleryImages' | 'userAvatar' | 'vibeApplyBusy'
  | 'vibeApplyingProposalId' | 'planApprovalBusy' | 'repairExecuteBusy' | 'verifiedQueryQuestion' | 'verifiedQueryCulture'> & {
    message: ChatMessage;
    /** Numbers, not an object, so an unchanged estimate does not render the row again. */
    inputTokens?: number;
    outputTokens?: number;
    canHandOffToDesigner: boolean;
    actions: EndoPanelRowActions;
  };

/** One message of the panel: while an answer streams, only its own row renders (issue #326). */
export const EndoPanelMessageRow: React.FC<EndoPanelMessageRowProps> = memo(({
  message,
  messageIndex,
  inputTokens,
  outputTokens,
  canHandOffToDesigner,
  actions,
  ...rest
}) => {
  const turnTokenUsage = useMemo(() => (
    inputTokens === undefined || outputTokens === undefined ? null : { inputTokens, outputTokens }
  ), [inputTokens, outputTokens]);

  return (
    <ChatMessageRow
      {...rest}
      message={message}
      messageIndex={messageIndex}
      turnTokenUsage={turnTokenUsage}
      turnTelemetry={message.role === 'assistant' ? message.turnTelemetry : undefined}
      onEdit={actions.onEdit}
      onConfirmAction={actions.onConfirmAction}
      onVibeConfirm={message.vibeProposal && !message.vibeApplied ? () => actions.onVibeConfirm(messageIndex) : undefined}
      onVibeReject={message.vibeProposal ? (reasonTag) => actions.onVibeReject(messageIndex, reasonTag) : undefined}
      onRevertProposalZone={message.vibeProposal
        ? (changeSetId, zone) => actions.onRevertProposalZone(messageIndex, changeSetId, zone)
        : undefined}
      onDesignerHandoff={canHandOffToDesigner ? actions.onDesignerHandoff : undefined}
      onApproveSemanticPlan={actions.onApproveSemanticPlan}
      onRepairRevisionExecute={actions.onRepairRevisionExecute}
      onContinueAgentTurn={actions.onContinueAgentTurn}
      onClarifyingReply={actions.onClarifyingReply}
      onOpenFormOffer={actions.onOpenFormOffer}
      onStartGrantedTask={actions.onStartGrantedTask}
    />
  );
});
EndoPanelMessageRow.displayName = 'EndoPanelMessageRow';
