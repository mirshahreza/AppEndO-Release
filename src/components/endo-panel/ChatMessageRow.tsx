import type { ProposalRejectReasonTag } from '../../shared/api/contracts/ai/proposalOutcomeTypes';
import {
    Blocks,
    Bot,
    Check,
    Copy,
    Pencil,
    Trash2,
    Undo2,
    X
} from 'lucide-react';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import { AgentActivityFeed } from '../../features/endo/components/AgentActivityFeed';
import { AgentTodoListWidget } from '../../features/endo/components/AgentTodoListWidget';
import { ChangeGraphPanel } from '../../features/endo/components/ChangeGraphPanel';
import { ConnectionErrorBanner } from '../../features/endo/components/ConnectionErrorBanner';
import { ContextUnderstandingPanel } from '../../features/endo/components/ContextUnderstandingPanel';
import { EngineeringPipelineStatus } from '../../features/endo/components/EngineeringPipelineStatus';
import { EngineeringVerificationPanel } from '../../features/endo/components/EngineeringVerificationPanel';
import { EngineeringWorkspacePanel } from '../../features/endo/components/EngineeringWorkspacePanel';
import { EndoDetailsPanel } from '../../features/endo/components/EndoDetailsPanel';
import { EndoApprovalCard } from '../../features/endo/components/EndoApprovalCard';
import { EndoFormOfferCard } from '../../features/endo/components/EndoFormOfferCard';
import { GrantProposalCard } from '../../features/endo/components/GrantProposalCard';
import type { GrantProposal } from '../../shared/api/contracts/ai/delegatedGrant';
import { SaveVerifiedQueryAction } from '../../features/endo/components/SaveVerifiedQueryAction';
import { ChatDataResultTables } from '../../features/endo/components/ChatDataResultTable';
import { EndoLink } from '../../features/endo/components/EndoLink';
import { buildEndoRunData, parseEndoHref, type EndoLinkRef } from '../../features/endo/lib/endoLinks';
import { SemanticPlanApprovalBar } from '../../features/endo/components/SemanticPlanApprovalBar';
import { SemanticPlanPanel } from '../../features/endo/components/SemanticPlanPanel';
import { cn } from '../../lib/utils';
import {
    sanitizeUserMessageForUi
} from '../../shared/api/contracts/ai/agentMessageAttachments';
import type { DesignerHandoffPayload, EndoFormOffer } from '../../shared/api/contracts/ai/agentTypes';
import {
    buildEngineeringPipelineViewModel,
    toEngineeringPipelineSnapshot
} from '../../shared/api/contracts/endo/engineeringPipeline.types';
import {
    resolvePanelApplyBlockedReason
} from '../../shared/lib/endo/endoCutover';
import { type DiffZone } from '../../shared/lib/endo/diffZones';
import { AppButton } from '../../shared/ui/AppButton';
import { SPLIT_BUTTON_MENU_ITEM_CLASS, SPLIT_BUTTON_MENU_PANEL_CLASS, useSplitButtonMenu } from '../../shared/ui/AppSplitButton';
import type { ChatImageGalleryItem } from '../../shared/ui/ChatImageLightbox';
import { ChatMessageAttachments } from '../../shared/ui/ChatMessageAttachments';
import { ChatMessageContent } from '../../shared/ui/ChatMessageContent';
import { VibeProposalPanel } from '../ai/VibeProposalPanel';
import { ChatTurnTokenUsageLabel, TaskDecompositionDisclosure, VibePlanDisclosure, VibeVerificationPanel } from './AgentProgressDetails';
import { AI_PANEL_ASSISTANT_AVATAR_CLASS, withCultureVars } from './endoPanelChrome';
import { buildMessageCopyText, formatToolStepsCopyText } from './endoPanelCopyText';
import type { ChatEditConfirmAction, ChatMessage } from './endoPanelTypes';

export const ChatMessageRow: React.FC<{
  message: ChatMessage;
  messageIndex: number;
  isLastMessage: boolean;
  isProcessing: boolean;
  galleryImages?: ChatImageGalleryItem[];
  turnTokenUsage?: { inputTokens: number; outputTokens: number } | null;
  turnTelemetry?: ChatMessage['turnTelemetry'];
  userAvatar: {
    src: string | null;
    initial: string;
    alt: string;
  };
  onEdit: (index: number) => void;
  onConfirmAction: (action: ChatEditConfirmAction) => void;
  onVibeConfirm?: () => void;
  onVibeReject?: (reasonTag?: ProposalRejectReasonTag) => void;
  onRevertProposalZone?: (changeSetId: string, zone: DiffZone) => void;
  onDesignerHandoff?: (item: DesignerHandoffPayload) => void;
  onApproveSemanticPlan?: (bindingId: string, messageIndex: number) => void;
  onRepairRevisionExecute?: (messageIndex: number) => void;
  vibeApplyBusy?: boolean;
  /** proposalId whose apply is running, so only that card shows the in-progress label. */
  vibeApplyingProposalId?: string | null;
  planApprovalBusy?: boolean;
  repairExecuteBusy?: boolean;
  onContinueAgentTurn?: () => void;
  onClarifyingReply?: (answer: string) => void;
  /** #31 (decision 18) — open an offered form pre-filled. */
  onOpenFormOffer?: (offer: EndoFormOffer) => void;
  onStartGrantedTask?: (proposal: GrantProposal) => Promise<void>;
  /**
   * #31 decision 16 — the user's question this answer replies to, given only to admins and
   * developers: the answer then offers "Save as verified query".
   */
  verifiedQueryQuestion?: string;
  verifiedQueryCulture?: string;
}> = memo(({
  message,
  messageIndex,
  isLastMessage,
  isProcessing,
  galleryImages,
  turnTokenUsage,
  turnTelemetry,
  userAvatar,
  onEdit,
  onConfirmAction,
  onVibeConfirm,
  onVibeReject,
  onRevertProposalZone,
  onDesignerHandoff,
  onApproveSemanticPlan,
  onRepairRevisionExecute,
  vibeApplyBusy,
  vibeApplyingProposalId,
  planApprovalBusy,
  repairExecuteBusy,
  onContinueAgentTurn,
  onClarifyingReply,
  onOpenFormOffer,
  onStartGrantedTask,
  verifiedQueryQuestion,
  verifiedQueryCulture,
}) => {
  const t = useCultureT();
  const isUser = message.role === 'user';
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [copyFeedbackVisible, setCopyFeedbackVisible] = useState(false);
  const copyFeedbackTimerRef = useRef<number | null>(null);
  const menuRef = useSplitButtonMenu(isMenuOpen, setIsMenuOpen);
  const uiMessage = useMemo(() => (
    isUser
      ? sanitizeUserMessageForUi({
        role: 'user',
        content: message.content,
        attachments: message.attachments,
      })
      : message
  ), [isUser, message]);
  const copyText = useMemo(() => buildMessageCopyText(message), [message]);
  const shouldRenderMessageContent = Boolean(uiMessage.content?.trim());
  // #201 — `endo://` links in the reply get a hover card built from this message's own run data.
  const endoRunData = useMemo(() => (
    isUser
      ? null
      : buildEndoRunData({
        toolSteps: message.toolSteps,
        vibeProposal: message.vibeProposal,
        vibeValidation: message.vibeValidation,
      })
  ), [isUser, message.toolSteps, message.vibeProposal, message.vibeValidation]);
  // #201 phase 1 — clicking a link opens the full details side panel for it.
  const [endoDetailsRef, setEndoDetailsRef] = useState<EndoLinkRef | null>(null);
  const closeEndoDetails = useCallback(() => setEndoDetailsRef(null), []);
  const renderEndoLink = useCallback((text: string, href: string, key: string) => {
    const linkRef = parseEndoHref(href);
    if (!linkRef || !endoRunData) return null;
    return <EndoLink key={key} text={text} linkRef={linkRef} run={endoRunData} onOpen={setEndoDetailsRef} />;
  }, [endoRunData]);

  useEffect(() => () => {
    if (copyFeedbackTimerRef.current !== null) {
      window.clearTimeout(copyFeedbackTimerRef.current);
    }
  }, []);

  const handleCopyMessage = useCallback(async () => {
    if (!copyText) return;

    try {
      await navigator.clipboard.writeText(copyText);
      setIsMenuOpen(false);
      setCopyFeedbackVisible(true);
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
      copyFeedbackTimerRef.current = window.setTimeout(() => {
        setCopyFeedbackVisible(false);
        copyFeedbackTimerRef.current = null;
      }, 1500);
    } catch {
      // Clipboard access may be blocked; fail silently.
    }
  }, [copyText]);

  const menuItems: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    iconClassName: string;
    onClick: () => void;
    disabled?: boolean;
  }> = [];

  menuItems.push({
    key: 'copy',
    label: t('endo.message.copy'),
    icon: <Copy className="h-3.5 w-3.5" />,
    iconClassName: 'text-slate-600',
    onClick: () => { void handleCopyMessage(); },
    disabled: !copyText,
  });

  if (isUser) {
    menuItems.push({
      key: 'edit',
      label: t('endo.message.edit'),
      icon: <Pencil className="h-3.5 w-3.5" />,
      iconClassName: 'text-indigo-600',
      onClick: () => onEdit(messageIndex),
    });
  }

  if (!isLastMessage) {
    menuItems.push({
      key: 'rewind',
      label: t('endo.message.rewind'),
      icon: <Undo2 className="h-3.5 w-3.5" />,
      iconClassName: 'text-cyan-600',
      onClick: () => onConfirmAction({ type: 'truncateAfter', messageIndex }),
    });
  }

  menuItems.push(
    {
      key: 'delete-from',
      label: t('endo.message.deleteFromHere'),
      icon: <Trash2 className="h-3.5 w-3.5" />,
      iconClassName: 'text-rose-600',
      onClick: () => onConfirmAction({ type: 'truncateFrom', messageIndex }),
    },
    {
      key: 'delete-single',
      label: t('endo.message.deleteThis'),
      icon: <X className="h-3.5 w-3.5" />,
      iconClassName: 'text-rose-600',
      onClick: () => onConfirmAction({ type: 'deleteSingle', messageIndex }),
    },
  );

  const handleMenuItemClick = (onClick: () => void) => {
    setIsMenuOpen(false);
    onClick();
  };

  return (
    <div
      className={cn(
        'relative pt-2 text-xs',
        isUser ? 'ml-auto w-fit max-w-[85%] pe-[5px]' : 'w-full ps-[13px] pe-[5px]',
      )}
      data-chat-message
    >
      <div className={cn('flex min-w-0 flex-col', isUser ? 'items-end' : 'items-start')}>
        <div className="relative w-full min-w-0">
          <div
            ref={menuRef}
            className={cn(
              'absolute z-10',
              isUser ? '-top-3 -right-3' : '-top-3 -left-3',
            )}
            data-chat-message-menu
          >
            <button
              type="button"
              className={cn(
                'flex h-8 w-8 items-center justify-center overflow-hidden rounded-full transition-all',
                isProcessing ? 'cursor-default opacity-60' : 'cursor-pointer hover:ring-2 hover:ring-primary-500/20',
                isUser
                  ? 'border border-primary-500/20 bg-primary-subtle/70 text-primary-600 shadow-lg shadow-slate-400/35 ring-2 ring-white'
                  : AI_PANEL_ASSISTANT_AVATAR_CLASS,
              )}
              aria-label={
                copyFeedbackVisible
                  ? t('endo.message.copied')
                  : isUser
                    ? withCultureVars(t('endo.message.userActionsNamed'), { name: userAvatar.alt })
                    : t('endo.message.assistantActions')
              }
              aria-haspopup="menu"
              aria-expanded={isMenuOpen}
              disabled={isProcessing}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => {
                if (!isProcessing) {
                  setIsMenuOpen((open) => !open);
                }
              }}
            >
              {copyFeedbackVisible ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
              ) : isUser ? (
                userAvatar.src ? (
                  <img
                    src={userAvatar.src}
                    alt={userAvatar.alt}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="text-[10px] font-bold text-primary-700">{userAvatar.initial}</span>
                )
              ) : (
                <Bot className="h-[22px] w-[22px]" />
              )}
            </button>

            {isMenuOpen && !isProcessing ? (
              <div
                className={cn(
                  SPLIT_BUTTON_MENU_PANEL_CLASS,
                  'absolute top-[calc(100%+4px)] z-20 min-w-[11.5rem] py-1',
                  isUser ? 'right-0 left-auto' : 'left-0 right-auto',
                )}
                role="menu"
                aria-label={isUser ? t('endo.message.userActions') : t('endo.message.assistantActions')}
              >
                {menuItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    className={cn(
                      SPLIT_BUTTON_MENU_ITEM_CLASS,
                      'gap-2 py-2',
                      item.disabled && 'cursor-not-allowed opacity-50',
                    )}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => {
                      if (item.disabled) return;
                      handleMenuItemClick(item.onClick);
                    }}
                  >
                    <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center', item.iconClassName)}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className={cn(
            'relative w-full min-w-0 break-words px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap select-text',
            isUser
              ? 'rounded-tl-lg rounded-tr-none rounded-br-lg rounded-bl-lg border border-primary-500/20 bg-primary-subtle/60 pt-4 pe-5 text-slate-800 shadow-none transition-shadow hover:shadow-sm hover:shadow-primary-500/12'
              : 'rounded-tl-none rounded-tr-lg rounded-br-lg rounded-bl-lg border border-slate-100/90 bg-white pt-4 ps-5 text-slate-800 shadow-none transition-shadow hover:shadow-sm hover:shadow-slate-300/25',
          )}
          >
        {uiMessage.attachments?.length ? (
          <ChatMessageAttachments
            attachments={uiMessage.attachments}
            variant={isUser ? 'user' : 'assistant'}
            galleryImages={galleryImages}
          />
        ) : null}
        {message.turnProfileLabel ? (
          <p className="mb-1 text-[10px] font-medium text-slate-500">{message.turnProfileLabel}</p>
        ) : null}
        {message.agentTodos?.length ? (
          <AgentTodoListWidget todos={message.agentTodos} />
        ) : null}
        <AgentActivityFeed
          steps={message.toolSteps}
          thinking={message.agentThinking}
          isActive={!isUser && isLastMessage && isProcessing}
          copyStepsText={
            !isUser && (message.toolSteps?.length ?? 0) > 0
              ? formatToolStepsCopyText(message.toolSteps ?? [], message.agentThinking)
              : undefined
          }
        />
        {message.taskDecomposition ? (
          <TaskDecompositionDisclosure decomposition={message.taskDecomposition} />
        ) : null}
        {message.vibePlan ? (
          <VibePlanDisclosure plan={message.vibePlan} />
        ) : null}
        {message.approvalRequests?.map((approval) => (
          <EndoApprovalCard key={approval.approvalId} approval={approval} />
        ))}
        {message.formOffers?.map((offer) => (
          <EndoFormOfferCard
            key={offer.operationId}
            offer={offer}
            disabled={isProcessing}
            onOpenForm={onOpenFormOffer}
            onContinueInChat={onClarifyingReply}
          />
        ))}
        {message.grantProposals?.map((proposal) => (
          <GrantProposalCard key={proposal.proposalId} proposal={proposal} onStart={onStartGrantedTask} />
        ))}
        {message.clarifyingQuestion ? (
          <div className="mb-2 rounded border border-sky-200 bg-sky-50/80 px-2.5 py-2 text-[11px] text-sky-950">
            {message.clarifyingQuestion.reason ? (
              <p className="mb-1 text-[10px] text-sky-700">{message.clarifyingQuestion.reason}</p>
            ) : null}
            <p className="font-medium">{message.clarifyingQuestion.question}</p>
            {message.clarifyingQuestion.options?.length ? (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {message.clarifyingQuestion.options.map((option) => (
                  <AppButton
                    key={option}
                    type="button"
                    size="sm"
                    intent="secondary"
                    disabled={isProcessing}
                    onClick={() => onClarifyingReply?.(option)}
                  >
                    {option}
                  </AppButton>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {message.iterationLimitOffer ? (
          <div className="mt-2 rounded border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-900">
            <p>{message.iterationLimitOffer.message}</p>
            <AppButton
              type="button"
              size="sm"
              intent="secondary"
              className="mt-1.5"
              disabled={isProcessing}
              onClick={() => onContinueAgentTurn?.()}
            >
              Continue
            </AppButton>
          </div>
        ) : null}
        {message.vibeProposal && !message.engineeringPipeline ? (
          <VibeProposalPanel
            proposal={message.vibeProposal}
            validation={message.vibeValidation}
            onConfirm={onVibeConfirm ?? (() => undefined)}
            onReject={onVibeReject ?? (() => undefined)}
            onRevertZone={onRevertProposalZone}
            busy={vibeApplyBusy}
            applying={Boolean(vibeApplyingProposalId) && vibeApplyingProposalId === message.vibeProposal.proposalId}
            applied={message.vibeApplied}
            applyBlockedReason={resolvePanelApplyBlockedReason(message.engineeringRouting)}
          />
        ) : null}
        {message.vibeVerification ? (
          <VibeVerificationPanel verification={message.vibeVerification} />
        ) : null}
        {message.engineeringRouting
          && !message.engineeringRouting.useEngineeringPipeline
          && message.engineeringRouting.requestClass === 'ENGINEERING_CHANGE' ? (
          <p className="mb-1.5 rounded border border-slate-200 bg-slate-50/80 px-2 py-1 text-[10px] text-slate-600">
            Direct agent path — changes via proposals in this panel (no architecture pipeline)
          </p>
        ) : null}
        {message.engineeringRouting?.useEngineeringPipeline ? (
          <ContextUnderstandingPanel
            snapshot={toEngineeringPipelineSnapshot(message.engineeringRouting)}
          />
        ) : null}
        {message.engineeringRouting?.useEngineeringPipeline ? (
          <EngineeringPipelineStatus
            snapshot={toEngineeringPipelineSnapshot(message.engineeringRouting)}
            pipeline={message.engineeringPipeline
              ? buildEngineeringPipelineViewModel(message.engineeringPipeline, message.engineeringRouting)
              : undefined}
          />
        ) : null}
        {message.engineeringRouting?.useEngineeringPipeline && message.engineeringPipeline ? (
          <>
            <SemanticPlanApprovalBar
              pipeline={buildEngineeringPipelineViewModel(
                message.engineeringPipeline,
                message.engineeringRouting,
              )}
              onApprove={onApproveSemanticPlan
                ? (bindingId) => onApproveSemanticPlan(bindingId, messageIndex)
                : undefined}
              approving={planApprovalBusy}
            />
            <SemanticPlanPanel
              pipeline={buildEngineeringPipelineViewModel(
                message.engineeringPipeline,
                message.engineeringRouting,
              )}
            />
          </>
        ) : null}
        {message.engineeringPipeline ? (
          <ChangeGraphPanel
            pipeline={buildEngineeringPipelineViewModel(
              message.engineeringPipeline,
              message.engineeringRouting,
            )}
          />
        ) : null}
        {message.engineeringPipeline ? (
          <EngineeringWorkspacePanel
            pipeline={buildEngineeringPipelineViewModel(
              message.engineeringPipeline,
              message.engineeringRouting,
            )}
          />
        ) : null}
        {message.engineeringPipeline ? (
          <EngineeringVerificationPanel
            pipeline={buildEngineeringPipelineViewModel(
              message.engineeringPipeline,
              message.engineeringRouting,
            )}
            onRepairExecute={
              onRepairRevisionExecute
              && message.engineeringPipeline.repairRevisionId
              && message.engineeringPipeline.approvalBindingId
              && message.engineeringPipeline.deployable === false
                ? () => onRepairRevisionExecute(messageIndex)
                : undefined
            }
            repairExecuteBusy={repairExecuteBusy}
          />
        ) : null}
        {shouldRenderMessageContent ? (
          <ChatMessageContent
            content={uiMessage.content}
            attachments={uiMessage.attachments}
            tone={isUser ? 'user' : 'assistant'}
            galleryImages={galleryImages}
            renderLink={isUser ? undefined : renderEndoLink}
          />
        ) : null}
        {!isUser ? <ChatDataResultTables toolSteps={message.toolSteps} /> : null}
        {!isUser && verifiedQueryQuestion && !(isLastMessage && isProcessing) ? (
          <SaveVerifiedQueryAction
            question={verifiedQueryQuestion}
            culture={verifiedQueryCulture}
            toolSteps={message.toolSteps}
            disabled={isProcessing}
          />
        ) : null}
        {message.connectionError ? (
          <ConnectionErrorBanner error={message.connectionError} />
        ) : null}
        {message.stoppedByUser ? (
          <p className="mt-1 text-[11px] text-slate-500">{t('endo.panel.runStopped')}</p>
        ) : null}
        {onDesignerHandoff && message.designerHandoff?.length ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {message.designerHandoff.map((item) => (
              <AppButton
                key={item.layoutId}
                intent="confirm"
                size="sm"
                onClick={() => onDesignerHandoff(item)}
              >
                <Blocks className="h-3.5 w-3.5" />
                Open {item.name} in Designer
              </AppButton>
            ))}
          </div>
        ) : null}
          </div>
        </div>
      {endoDetailsRef && endoRunData ? (
        <EndoDetailsPanel linkRef={endoDetailsRef} run={endoRunData} onClose={closeEndoDetails} />
      ) : null}
      {!isUser && turnTokenUsage ? (
        <ChatTurnTokenUsageLabel
          inputTokens={turnTokenUsage.inputTokens}
          outputTokens={turnTokenUsage.outputTokens}
          telemetry={turnTelemetry}
          align="start"
        />
      ) : null}
      </div>
    </div>
  );
});
