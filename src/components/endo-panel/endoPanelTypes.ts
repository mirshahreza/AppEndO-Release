import type { GrantProposal } from '../../shared/api/contracts/ai/delegatedGrant';
import { type PanelChatMode } from '../../features/ai-chat';
import type { AgentPlanActMode, AgentPlanPayload, AgentStreamEngineeringPipelineEvent, AgentStreamRequestRoutingEvent, AgentTodoListItem, ChangeSet, DesignerHandoffPayload, EndoApprovalForm, EndoApprovalKind, EndoFormOffer, PostApplyVerificationResult, PromptTaskDecompositionPayload, ProposalViolation, ToolResult } from '../../shared/api/contracts/ai/agentTypes';
import {
    type AiChatContextResourceId
} from '../../shared/api/contracts/ai/chatContextResources';
import type { AiChatMessageTokenUsage } from '../../shared/api/contracts/ai/chatHistoryTypes';
import type { AgentMessageAttachment } from '../../shared/api/contracts/ai/agentMessageAttachments';
import type { AiPageContext } from '../../shared/api/contracts/ai/pageContext';
import { type ClassifiedConnectionError } from '../../shared/lib/endo/classifyConnectionError';


/** A message's media in the panel: the File Store reference the run request carries. */
export type ChatAttachment = AgentMessageAttachment;

export type AgentToolStep = {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'running' | 'done' | 'error';
  result?: ToolResult;
  activityTitle?: string;
  intention?: string;
  argsOneLiner?: string;
};

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments?: ChatAttachment[];
  tokenUsage?: AiChatMessageTokenUsage;
  toolSteps?: AgentToolStep[];
  agentThinking?: string;
  turnProfileLabel?: string;
  clarifyingQuestion?: { question: string; options?: string[]; reason?: string };
  /** #201 — risky actions waiting for the user's decision. */
  approvalRequests?: Array<{ approvalId: string; kind: EndoApprovalKind; subject: string; detail?: string; titleKey?: string; titleTexts?: Record<string, string>; form?: EndoApprovalForm }>;
  /** #31 (decision 18) — operations that have a form: open it pre-filled, or continue in chat. */
  formOffers?: EndoFormOffer[];
  /** #243 — background tasks the assistant proposed; the user starts them from the card. */
  grantProposals?: GrantProposal[];
  iterationLimitOffer?: { message: string; iterationCount: number };
  agentTodos?: AgentTodoListItem[];
  taskDecomposition?: PromptTaskDecompositionPayload;
  vibePlan?: AgentPlanPayload;
  vibeProposal?: { proposalId: string; changeSets: ChangeSet[] };
  vibeValidation?: { ok: boolean; violations: ProposalViolation[] };
  vibeApplied?: boolean;
  vibeVerification?: PostApplyVerificationResult;
  designerHandoff?: DesignerHandoffPayload[];
  engineeringRouting?: AgentStreamRequestRoutingEvent;
  engineeringPipeline?: AgentStreamEngineeringPipelineEvent;
  connectionError?: ClassifiedConnectionError;
  /** #31 — the user stopped this turn with the Stop button. */
  stoppedByUser?: boolean;
  turnTelemetry?: {
    tokensEstimate?: number;
    tokensBudget?: number;
    retrievalOperationCount?: number;
    draftToolCount?: number;
    iterationCount?: number;
  };
}

export type ChatEditConfirmAction =
  | { type: 'deleteSingle'; messageIndex: number }
  | { type: 'truncateAfter'; messageIndex: number }
  | { type: 'truncateFrom'; messageIndex: number };

export type ChatTurnRequest = {
  userMessageIndex: number;
  baseMessages: ChatMessage[];
  trimmedInput: string;
  effectiveChatMode: PanelChatMode;
  submitContextResources: AiChatContextResourceId[];
  agentPlanActMode?: AgentPlanActMode;
};

export type QueuedChatTurn = Omit<ChatTurnRequest, 'baseMessages'>;

export interface EndoPanelProps {
  isOpen: boolean;
  onClose: () => void;
  pageContext?: AiPageContext;
}

export type ChatHandoffMode = 'full-handoff' | 'brief' | 'action-items' | 'technical' | 'bullet';

export interface ChatHandoffModeOption {
  id: ChatHandoffMode;
  label: string;
  description: string;
  resultTitle: string;
  systemPrompt: string;
}
