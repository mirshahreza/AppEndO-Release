import {
    AlertTriangle,
    Bot,
    Brain,
    FileText,
    KeyRound,
    Check,
    ChevronDown,
    Clock,
    GripHorizontal,
    History,
    Loader2,
    Maximize2,
    MessageSquarePlus,
    Minimize2,
    PanelLeft,
    PanelRight,
    Plus,
    X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCultureT, useOptionalCulture } from '../core/culture/CultureContext';
import { useBuilderAreaOpen } from '../shared/hooks/useBuilderAreaOpen';
import type { ProposalRejectReasonTag } from '../shared/api/contracts/ai/proposalOutcomeTypes';
import { ChatModeDropdown, useAiChatStream, type PanelChatMode } from '../features/ai-chat';
import { buildDesignerHandoffUrl } from '../features/component-designer/lib/designerDraftPath';
import { useCurrentUserDisplay } from '../hooks/useCurrentUserDisplay';
import { cn } from '../lib/utils';
import { apiFetch, isApiError } from '../shared/api/client';
import { formatDeleteErrorMessage } from '../shared/api/mutationErrorMessage';
import {
    cloneAgentMessageAttachments,
    sanitizeUserMessageForUi
} from '../shared/api/contracts/ai/agentMessageAttachments';
import type { AiAutonomyTier } from '../shared/api/contracts/ai/autonomyTiers';
import { resolveRunAutonomyCeiling } from '../shared/lib/endo/evalAutonomy';
import type { AgentPlanActMode, AgentPlanPayload, AgentStreamEngineeringPipelineEvent, AgentStreamRequestRoutingEvent, AppliedChangeItem, ChangeSet, DesignerHandoffPayload, EndoFormOffer, FileDiffZone, PostApplyVerificationResult, ProposalViolation } from '../shared/api/contracts/ai/agentTypes';
import type { AiAgentCapabilityScope } from '../shared/api/contracts/ai/capabilityPacks';
import { DEFAULT_AGENT_CAPABILITY_SCOPE } from '../shared/api/contracts/ai/capabilityPacks';
import {
    DEFAULT_CHAT_CONTEXT_RESOURCE_IDS,
    buildEffectivePageContext,
    isVibeStudioPageContext,
    resolveAgentRunPageContext,
    resolveChatContextResources,
    resolveDefaultAgentContextResourceIds,
    resolveDefaultChatMode,
    type AiChatContextResourceId,
    type ChatContextResourceEnv
} from '../shared/api/contracts/ai/chatContextResources';
import { generateChatTitleFromMessage } from '../shared/api/contracts/ai/chatHistoryValidators';
import {
    toAiChatContextEntityRef,
    type AiChatContextEntityRef
} from '../shared/api/contracts/ai/chatContextEntity';
import { consumeEndoLaunch, usePendingEndoLaunch } from '../shared/ui/shell/endoLaunch';
import { resolveModelContextWindowTokens } from '../shared/api/contracts/ai/constants';
import {
    type EngineeringPipelineViewModel
} from '../shared/api/contracts/endo/engineeringPipeline.types';
import {
    fetchAiChatSession,
    useAiChatSessionsQuery,
    downloadAiChatExport,
    useCreateAiChatSessionMutation,
    useDeleteAiChatSessionMutation,
    useDeleteAllAiChatSessionsMutation,
    useUpdateAiChatSessionMutation,
} from '../shared/api/queries/aiChatHistory';
import { useAiMcpAccessMeQuery } from '../shared/api/queries/aiMcpAccess';
import { useAiSettingsQuery, useAvailableAiModelsQuery } from '../shared/api/queries/aiModels';
import { resolveEndoDisplayName } from '../shared/lib/endoDisplayName';
import { usePortalAssistantBrand } from '../app/platform/usePortalAssistantBrand';
import { EndoDisplayNameContext } from '../shared/ui/shell/endoDisplayNameContext';
import { enrichAskModeAssistantWithAgentSuggestion } from '../shared/lib/agentModeSwitchSuggestion';
import { streamAiAgentRun } from '../shared/lib/aiAgentStream';
import { formatAgentActivityArgsOneLiner } from '../shared/lib/endo/agentActivityLabels';
import {
    V1_DIRECT_WRITE_BLOCKED_MESSAGE,
    resolvePanelApplyBlockedReason,
    shouldBlockPanelAutoApply,
} from '../shared/lib/endo/endoCutover';
import {
    beginPerceivedLatencyTurn,
    completePerceivedLatencyTurn,
    type PerceivedActivityKind,
} from '../shared/lib/endo/chatPerceivedLatencyTelemetry';
import {
    appendImmediateUserEcho,
    dequeueSubmitTurn,
    enqueueSubmitTurn,
    resolveChatSubmitDispatch,
} from '../shared/lib/endo/chatSubmitQueue';
import {
    estimateAssistantTurnTokenUsage
} from '../shared/lib/endo/chatTurnTokenUsage';
import { classifyConnectionError, type ClassifiedConnectionError } from '../shared/lib/endo/classifyConnectionError';
import { computeLineDiffZones, revertDiffZone, type DiffZone } from '../shared/lib/endo/diffZones';
import {
    archiveAgentThinkingIntoSteps,
    preserveActivityStepsOnConnectionFailure,
} from '../shared/lib/endo/preserveActivityOnConnectionFailure';
import { resolveStudioMountPathPrefix } from '../shared/lib/designerComponentPath';
import { endoFormHandoffUrl, putEndoFormHandoff } from '../shared/lib/endo/endoFormHandoff';
import {
    resolvePreferredAgentModelId,
    shouldAutoUpgradeAgentModel,
} from '../shared/lib/resolvePreferredAgentModel';
import { useViewportTier } from '../shared/lib/useViewportTier';
import {
    detectProposalConfirmIntent,
    findPendingVibeProposal,
} from '../shared/lib/vibeProposalUi';
import { isCompactChromeTier } from '../shared/lib/viewportTokens';
import { UiContextChatPanel, UiInput } from '../shared/ui';
import { AppButton } from '../shared/ui/AppButton';
import {
    resolveInitialEndoUiState,
} from '../shared/ui/endoPreferences';
import { showAppFeedbackToast } from '../shared/ui/appFeedbackToast';
import { SPLIT_BUTTON_DROP_UP_MENU_FIXED_CLASS, SPLIT_BUTTON_MENU_ITEM_CLASS, useFixedDropDownMenuStyle, useSplitButtonMenu } from '../shared/ui/AppSplitButton';
import { collectChatImageGallery } from '../shared/ui/chatImageGallery';
import {
    ICON_ACTION_BUTTON_BASE_CLASS,
    ICON_ACTION_CANCEL_CLASS,
    ICON_ACTION_CONFIRM_CLASS
} from '../shared/ui/surfaceClasses';
import { AgentCapabilityDropdown } from './ai/AgentCapabilityDropdown';
import { MyAssistantMemoryDialog } from '../features/endo/components/MyAssistantMemoryDialog';
import { MyDocumentsDialog } from '../features/endo/components/MyDocumentsDialog';
import { MyGrantsDialog } from '../features/endo/components/MyGrantsDialog';
import type { GrantProposal } from '../shared/api/contracts/ai/delegatedGrant';
import { startGrantedTask } from '../shared/api/queries/myGrants';
import { AiPanelMessageList } from './ai/AiPanelMessageList';
import { VibeAppliedChangesFooter } from './ai/VibeAppliedChangesFooter';
import {
    ThinkingAnimatedLabel,
} from './endo-panel/AgentProgressDetails';
import {
    PendingFileAttachmentChip,
    PendingImageAttachmentChip,
    collectClipboardFiles,
    filesToAttachments,
} from './endo-panel/endoPanelAttachments';
import { CHAT_FILE_ACCEPT } from '../shared/api/contracts/ai/chatFiles';
import {
    AI_PANEL_ASSISTANT_AVATAR_CLASS,
    AI_PANEL_BODY_SURFACE_CLASS,
    AI_PANEL_BORDER_CLASS,
    AI_PANEL_CARD_SURFACE_CLASS,
    AI_PANEL_DOCK_SPLITTER_CLASS,
    AI_PANEL_FOOTER_SURFACE_CLASS,
    AI_PANEL_HEADER_ACTION_SEPARATOR_CLASS,
    AI_PANEL_HEADER_ICON_BUTTON_CLASS,
    AI_PANEL_HEADER_ROW1_SURFACE_CLASS,
    AI_PANEL_HEADER_ROW2_SURFACE_CLASS,
    AI_PANEL_HEADER_ROW3_SURFACE_CLASS,
    AI_PANEL_MAIN_HEADER_HEIGHT_CLASS,
    AI_PANEL_MAIN_HEADER_HEIGHT_DOCKED_CLASS,
    AI_PANEL_PROMPT_BOX_CLASS,
    AI_PANEL_PROMPT_INPUT_SURFACE_CLASS,
    AI_PANEL_PROMPT_SURFACE_CLASS,
    AI_PANEL_SUBBAR_INSET_CLASS,
    AI_PANEL_SURFACE_CLASS,
    AgentPlanActToggle,
    AgentAutonomyDropdown,
    resolveChatAutonomyTier,
    AiPanelPromptToolbarSeparator,
    DEFAULT_CHAT_TITLE_KEY,
    formatLocalizedQueuedPlaceholder,
    getAiPanelDockButtonClassName,
    groupModelsByProvider,
    isChatSessionNotFoundError,
    renderCapabilities,
    withCultureVars,
} from './endo-panel/endoPanelChrome';
import {
    buildConversationTranscript,
    cloneChatMessages,
    serializeMessagesForStorage,
} from './endo-panel/endoPanelCopyText';
import {
    getChatHandoffModeOption,
} from './endo-panel/endoPanelHandoff';
import {
    ChatTokenIndicator,
    estimateCurrentTokens,
} from './endo-panel/endoPanelTokens';
import {
    applyPinnedTurnUpdate,
    commitPinnedTurnToRef,
    commitTurnMessages,
    pinUserTurnSnapshot,
    updateTurnAssistantMessage,
} from './endo-panel/endoPanelTurns';
import type {
    AgentToolStep,
    EndoPanelProps,
    ChatAttachment,
    ChatEditConfirmAction,
    ChatHandoffMode,
    ChatMessage,
    ChatTurnRequest,
    QueuedChatTurn,
} from './endo-panel/endoPanelTypes';
import {
    ChatEditConfirmModal,
    ChatHandoffConfirmModal,
} from './endo-panel/ChatConfirmModals';
import {
    ChatContextResourceRow,
} from './endo-panel/ChatContextResources';
import {
    ChatHistoryDeleteAllConfirmModal,
    ChatHistoryDeleteConfirmModal,
    ChatHistoryPanel,
} from './endo-panel/ChatHistoryPanel';
import { ChatMessageRow } from './endo-panel/ChatMessageRow';
import { EndoPanelMessageRow, type EndoPanelRowActions } from './endo-panel/EndoPanelMessageRow';
import { createTextDeltaBuffer } from './endo-panel/textDeltaBuffer';
import { useEndoPanelLayout } from './endo-panel/useEndoPanelLayout';
import { principalMayUseRawData } from '../shared/api/contracts/ai/rawDataAccess';
ChatMessageRow.displayName = 'ChatMessageRow';

const initialEndoUiState = resolveInitialEndoUiState();

/** #31 — Plan mode writes GitHub issues: admins and developers only. */
const USER_CHAT_MODE_IDS: PanelChatMode[] = ['ask', 'agent'];

export const EndoPanel = ({ isOpen, onClose, pageContext }: EndoPanelProps) => {
  const t = useCultureT();
  const isRtl = useOptionalCulture()?.direction === 'rtl';
  const defaultChatTitle = t(DEFAULT_CHAT_TITLE_KEY);
  const navigate = useNavigate();
  const viewportTier = useViewportTier();
  const isOverlayShell = isCompactChromeTier(viewportTier);
  const { send: sendAiChatStream, cancel: cancelAiChatStream } = useAiChatStream();
  const { avatarXs, avatarInitial, displayName, currentUser } = useCurrentUserDisplay();
  const currentUserId = currentUser?.id;
  // #31 decision 16 — admins and developers may save an answer as a verified query.
  const mayVerifyQueries = principalMayUseRawData({ roles: currentUser?.roles ?? [] });
  // #31 — every signed-in user chats; code proposals (apply, rollback, plan approval), Plan mode and
  // the AI settings are for admins and developers (the server's developer and admin routes).
  const mayUseCodingTools = mayVerifyQueries;
  const isAdmin = (currentUser?.roles ?? []).includes('ADMIN');
  const userAvatar = useMemo(() => ({
    src: avatarXs,
    initial: avatarInitial,
    alt: displayName,
  }), [avatarInitial, avatarXs, displayName]);
  const availableModelsQuery = useAvailableAiModelsQuery(isOpen);
  // Project notes live in the admin-only AI settings; nobody else asks for them.
  const aiSettingsQuery = useAiSettingsQuery({ enabled: isOpen && isAdmin });
  const portalAssistant = usePortalAssistantBrand();
  const endoDisplayName = resolveEndoDisplayName(
    availableModelsQuery.data?.agentDisplayName,
    portalAssistant.displayName,
  );
  const endoIconUrl = portalAssistant.iconUrl;
  const chatSessionsQuery = useAiChatSessionsQuery(isOpen, currentUserId);
  const createChatSessionMutation = useCreateAiChatSessionMutation(currentUserId);
  const updateChatSessionMutation = useUpdateAiChatSessionMutation(currentUserId);
  const deleteChatSessionMutation = useDeleteAiChatSessionMutation(currentUserId);
  const deleteAllChatSessionsMutation = useDeleteAllAiChatSessionsMutation(currentUserId);
  const [chatMode, setChatMode] = useState<PanelChatMode>(() => resolveDefaultChatMode(pageContext));
  const [agentPlanActMode, setAgentPlanActMode] = useState<AgentPlanActMode>('implement');
  const mcpAccessQuery = useAiMcpAccessMeQuery(isOpen && chatMode === 'agent');

  const allowedCapabilityPacks = mcpAccessQuery.data?.packs ?? [];
  // #31 — autonomy for this chat: starts at the server default (CO_PILOT), capped by the roles.
  const autonomyAccess = mcpAccessQuery.data?.autonomy;
  const autonomyEvalCeilings = mcpAccessQuery.data?.autonomyEvalCeilings;
  const [chosenAutonomyTier, setChosenAutonomyTier] = useState<AiAutonomyTier | undefined>(undefined);
  const autonomyTierRef = useRef<AiAutonomyTier | undefined>(undefined);
  // #31 — the run's date, calendar and language follow the page's culture.
  const culture = useOptionalCulture();
  const cultureRef = useRef(culture);
  cultureRef.current = culture;
  const enabledMcpServers = useMemo(
    () => mcpAccessQuery.data?.mcpServers ?? [],
    [mcpAccessQuery.data],
  );
  const defaultAgentCapabilityScope = mcpAccessQuery.data?.defaultScope;
  const [agentCapabilityScope, setAgentCapabilityScope] = useState<AiAgentCapabilityScope>(
    () => ({ ...DEFAULT_AGENT_CAPABILITY_SCOPE, packIds: [...DEFAULT_AGENT_CAPABILITY_SCOPE.packIds] }),
  );
  const [agentMcpWarnings, setAgentMcpWarnings] = useState<string[]>([]);
  const [vibeApplyBusy, setVibeApplyBusy] = useState(false);
  const [vibeApplyingProposalId, setVibeApplyingProposalId] = useState<string | null>(null);
  const [backgroundTaskSubmitting, setBackgroundTaskSubmitting] = useState(false);
  const [planApprovalBusy, setPlanApprovalBusy] = useState(false);
  const [repairExecuteBusy, setRepairExecuteBusy] = useState(false);
  const [appliedChangeBatch, setAppliedChangeBatch] = useState<{
    applyId: number;
    items: AppliedChangeItem[];
  } | null>(null);
  const [rejectingChangeSetId, setRejectingChangeSetId] = useState<string | null>(null);
  const [rejectingZoneKey, setRejectingZoneKey] = useState<string | null>(null);
  const [activeVibeProposal, setActiveVibeProposal] = useState<{ proposalId: string; changeSets: ChangeSet[] } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  // #31 — the turn in progress, so Stop can abort it here and on the server.
  const turnAbortRef = useRef<AbortController | null>(null);
  const agentRunIdRef = useRef<string | null>(null);
  const [queuedSubmitCount, setQueuedSubmitCount] = useState(0);
  const [selectedModelId, setSelectedModelId] = useState('');
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(
    () => initialEndoUiState.activeSessionId,
  );
  const [chatTitle, setChatTitle] = useState(defaultChatTitle);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(defaultChatTitle);
  const [isHistoryPanelOpen, setIsHistoryPanelOpen] = useState(false);
  // #31 decision 22 — My assistant memory (the signed-in user's own memories).
  const [isMyMemoryOpen, setIsMyMemoryOpen] = useState(false);
  // #243 — what the user let the assistant do without them.
  const [isMyGrantsOpen, setIsMyGrantsOpen] = useState(false);
  const [isMyDocumentsOpen, setIsMyDocumentsOpen] = useState(false);
  const [historyFilterQuery, setHistoryFilterQuery] = useState('');
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [chatEditConfirm, setChatEditConfirm] = useState<ChatEditConfirmAction | null>(null);
  const [isHandoffConfirmOpen, setIsHandoffConfirmOpen] = useState(false);
  const [chatHistoryDeleteTarget, setChatHistoryDeleteTarget] = useState<{ id: number; title: string } | null>(null);
  const [isChatHistoryDeleteAllOpen, setIsChatHistoryDeleteAllOpen] = useState(false);
  /** Shown in whichever chat delete confirm is open. */
  const [chatHistoryDeleteError, setChatHistoryDeleteError] = useState<string | null>(null);
  /** CACL — the record this chat was launched with (chip label = session title). */
  const [launchEntity, setLaunchEntity] = useState<{ ref: AiChatContextEntityRef; title: string } | null>(null);
  const launchEntityRef = useRef<{ ref: AiChatContextEntityRef; title: string } | null>(null);
  launchEntityRef.current = launchEntity;
  const pendingLaunch = usePendingEndoLaunch();
  const [attachedContextResourceIds, setAttachedContextResourceIds] = useState<AiChatContextResourceId[]>(
    () => (
      isVibeStudioPageContext(pageContext)
        ? resolveDefaultAgentContextResourceIds(pageContext)
        : [...DEFAULT_CHAT_CONTEXT_RESOURCE_IDS]
    ),
  );
  const {
    isPanelMaximized,
    panelDockSide,
    isSideDocked,
    effectiveDockSide,
    effectiveDockWidth,
    isDockedLayout,
    panelPos,
    panelSize,
    isDragging,
    isResizing,
    isDockResizing,
    togglePanelDock,
    togglePanelMaximize,
    handleMouseDown,
    handleResizeMouseDown,
    handleDockResizeMouseDown,
  } = useEndoPanelLayout({ isOpen, isOverlayShell, activeSessionId, initialEndoUiState });
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const modelMenuRef = useSplitButtonMenu(isModelMenuOpen, setIsModelMenuOpen);
  const modelMenuStyle = useFixedDropDownMenuStyle(isModelMenuOpen, modelMenuRef, {
    align: 'end',
    minWidth: 256,
    maxHeight: 256,
  });
  const previousUserIdRef = useRef<number | undefined>(undefined);
  const activeSessionIdRef = useRef<number | null>(initialEndoUiState.activeSessionId);
  const chatTitleRef = useRef(defaultChatTitle);
  const messagesRef = useRef<ChatMessage[]>([]);
  const isProcessingRef = useRef(false);
  const submitQueueRef = useRef<QueuedChatTurn[]>([]);
  const agentCapabilityScopeRef = useRef<AiAgentCapabilityScope>(agentCapabilityScope);
  const agentPlanActModeRef = useRef(agentPlanActMode);
  const persistChatSessionChainRef = useRef<Promise<void>>(Promise.resolve());

  const hasRestoredSessionRef = useRef(false);


  const availableModels = availableModelsQuery.data?.models ?? [];
  const defaultModelId = availableModelsQuery.data?.defaultModelId ?? '';
  const preferredAgentModelId = useMemo(
    () => resolvePreferredAgentModelId(availableModels, defaultModelId),
    [availableModels, defaultModelId],
  );
  const activeModelId = useMemo(() => {
    const modePrefersStrong = chatMode === 'agent' || chatMode === 'plan';
    const requested = selectedModelId || defaultModelId;

    if (modePrefersStrong && shouldAutoUpgradeAgentModel(selectedModelId, defaultModelId)) {
      if (availableModels.some((model) => model.id === preferredAgentModelId)) {
        return preferredAgentModelId;
      }
    }

    if (availableModels.some((model) => model.id === requested)) {
      return requested;
    }

    return modePrefersStrong ? preferredAgentModelId : defaultModelId;
  }, [availableModels, chatMode, defaultModelId, preferredAgentModelId, selectedModelId]);
  const selectedModel = availableModels.find((model) => model.id === activeModelId) ?? null;
  const supportsAgentMode = Boolean(selectedModel?.capabilities.tools);

  useEffect(() => {
    if (!defaultAgentCapabilityScope || activeSessionId) return;
    setAgentCapabilityScope({
      packIds: [...defaultAgentCapabilityScope.packIds],
      mcpServerIds: [...defaultAgentCapabilityScope.mcpServerIds],
    });
  }, [defaultAgentCapabilityScope, activeSessionId]);

  useEffect(() => {
    agentCapabilityScopeRef.current = agentCapabilityScope;
  }, [agentCapabilityScope]);

  useEffect(() => {
    agentPlanActModeRef.current = agentPlanActMode;
  }, [agentPlanActMode]);

  useEffect(() => {
    if (!mcpAccessQuery.data) return;
    const allowedPackIds = new Set(mcpAccessQuery.data.packs.map((pack) => pack.id));
    const allowedMcpIds = new Set(mcpAccessQuery.data.mcpServers.map((server) => server.id));
    setAgentCapabilityScope((current) => {
      const nextPackIds = current.packIds.filter((packId) => allowedPackIds.has(packId));
      const nextMcpServerIds = current.mcpServerIds.filter((serverId) => allowedMcpIds.has(serverId));
      if (
        nextPackIds.length === current.packIds.length
        && nextMcpServerIds.length === current.mcpServerIds.length
      ) {
        return current;
      }
      return { packIds: nextPackIds, mcpServerIds: nextMcpServerIds };
    });
  }, [mcpAccessQuery.data]);

  useEffect(() => {
    const enabledIds = new Set(enabledMcpServers.map((server) => server.id));
    setAgentCapabilityScope((current) => {
      const nextMcpServerIds = current.mcpServerIds.filter((id) => enabledIds.has(id));
      if (nextMcpServerIds.length === current.mcpServerIds.length) {
        return current;
      }
      return { ...current, mcpServerIds: nextMcpServerIds };
    });
  }, [enabledMcpServers]);

  const groupedModels = useMemo(() => groupModelsByProvider(availableModels), [availableModels]);
  const supportsFileInput = Boolean(selectedModel?.capabilities.vision);
  const contextWindowTokens = resolveModelContextWindowTokens(
    activeModelId,
    selectedModel?.contextWindowTokens,
  );
  const currentTokenUsage = useMemo(
    () => estimateCurrentTokens(messages, input, pendingAttachments),
    [messages, input, pendingAttachments],
  );
  const chatImageGalleryRef = useRef<ReturnType<typeof collectChatImageGallery>>([]);
  const chatImageGallery = useMemo(() => {
    // The same images keep the same list: every message row receives it.
    const next = collectChatImageGallery(messages);
    const current = chatImageGalleryRef.current;
    const same = next.length === current.length
      && next.every((item, index) => item.src === current[index]!.src && item.alt === current[index]!.alt);
    if (!same) chatImageGalleryRef.current = next;
    return chatImageGalleryRef.current;
  }, [messages]);
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    chatTitleRef.current = chatTitle;
  }, [chatTitle]);

  useEffect(() => {
    // While a turn is in flight, messagesRef is the source of truth for stream updates.
    // Syncing React state back into the ref mid-turn can revive a stale polluted user bubble.
    if (isProcessingRef.current) return;
    messagesRef.current = messages;
  }, [messages]);

  // isProcessingRef is updated synchronously at turn start/end — do not mirror from
  // isProcessing state (that lag was able to reopen the messagesRef sync window mid-turn).

  const clearSubmitQueue = useCallback(() => {
    submitQueueRef.current = [];
    setQueuedSubmitCount(0);
  }, []);

  const handleChatModeChange = useCallback((nextMode: PanelChatMode) => {
    setChatMode(nextMode);
  }, []);

  useEffect(() => {
    if (!mayUseCodingTools && chatMode === 'plan') setChatMode('ask');
  }, [chatMode, mayUseCodingTools]);

  const handleAgentCapabilityScopeChange = useCallback((nextScope: AiAgentCapabilityScope) => {
    setAgentCapabilityScope(nextScope);
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) return;
    void updateChatSessionMutation.mutateAsync({
      id: sessionId,
      payload: { agentCapabilityScope: nextScope },
    }).catch(() => undefined);
  }, [updateChatSessionMutation]);

  const clearActiveChatSession = useCallback(() => {
    setActiveSessionId(null);
    activeSessionIdRef.current = null;
  }, []);

  const persistChatSession = useCallback(async (
    nextMessages: ChatMessage[],
    options?: { title?: string; sessionId?: number | null },
  ) => {
    if (!currentUserId) return;

    const runPersist = async () => {
      let sessionId = options?.sessionId ?? activeSessionIdRef.current;
      if (!nextMessages.length && !sessionId) return;

      const resolvedTitle = options?.title ?? chatTitleRef.current;
      const payload = {
        title: resolvedTitle,
        modelId: activeModelId || undefined,
        messages: serializeMessagesForStorage(nextMessages),
        agentCapabilityScope: agentCapabilityScopeRef.current,
      };

      if (sessionId) {
        try {
          const session = await updateChatSessionMutation.mutateAsync({ id: sessionId, payload });
          setAgentCapabilityScope({
            packIds: [...session.agentCapabilityScope.packIds],
            mcpServerIds: [...session.agentCapabilityScope.mcpServerIds],
          });
          return;
        } catch (error) {
          if (!isChatSessionNotFoundError(error)) {
            throw error;
          }
          clearActiveChatSession();
          sessionId = null;
        }
      }

      if (!nextMessages.length) return;

      const firstUserMessage = nextMessages.find((message) => message.role === 'user')?.content ?? '';
      const session = await createChatSessionMutation.mutateAsync({
        ...payload,
        // A launched chat keeps its record title (CACL-Q2); otherwise title from the first message.
        title: launchEntityRef.current && resolvedTitle.trim()
          ? resolvedTitle
          : generateChatTitleFromMessage(firstUserMessage),
      });
      setActiveSessionId(session.id);
      activeSessionIdRef.current = session.id;
      setChatTitle(session.title);
      setTitleDraft(session.title);
      setAgentCapabilityScope({
        packIds: [...session.agentCapabilityScope.packIds],
        mcpServerIds: [...session.agentCapabilityScope.mcpServerIds],
      });
    };

    persistChatSessionChainRef.current = persistChatSessionChainRef.current
      .catch(() => undefined)
      .then(runPersist);
    await persistChatSessionChainRef.current;
  }, [
    activeModelId,
    clearActiveChatSession,
    createChatSessionMutation,
    currentUserId,
    updateChatSessionMutation,
  ]);

  const startNewChat = useCallback(() => {
    clearSubmitQueue();
    setMessages([]);
    messagesRef.current = [];
    setInput('');
    setPendingAttachments([]);
    clearActiveChatSession();
    setActiveVibeProposal(null);
    setAppliedChangeBatch(null);
    setRejectingChangeSetId(null);
    setChatTitle(defaultChatTitle);
    setTitleDraft(defaultChatTitle);
    setIsEditingTitle(false);
    setIsHistoryPanelOpen(false);
    setHistoryFilterQuery('');
    setChatEditConfirm(null);
    setIsHandoffConfirmOpen(false);
    setChatHistoryDeleteTarget(null);
    setLaunchEntity(null);
    launchEntityRef.current = null;
    setAttachedContextResourceIds(
      isVibeStudioPageContext(pageContext)
        ? resolveDefaultAgentContextResourceIds(pageContext)
        : [...DEFAULT_CHAT_CONTEXT_RESOURCE_IDS],
    );
    setChatMode(resolveDefaultChatMode(pageContext));
    setAgentCapabilityScope({
      packIds: [...(defaultAgentCapabilityScope?.packIds ?? DEFAULT_AGENT_CAPABILITY_SCOPE.packIds)],
      mcpServerIds: [...(defaultAgentCapabilityScope?.mcpServerIds ?? [])],
    });
  }, [clearActiveChatSession, defaultAgentCapabilityScope, pageContext, clearSubmitQueue]);

  const restoreLatestApplyId = useCallback(async (sessionId: number) => {
    if (!mayUseCodingTools) {
      setAppliedChangeBatch(null);
      return;
    }
    try {
      const res = await apiFetch(`/api/ai/agent/latest-apply?sessionId=${sessionId}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data.applyId === 'number') {
        const items = Array.isArray(data.appliedChanges)
          ? data.appliedChanges.filter((item: AppliedChangeItem) => (
            typeof item?.changeSetId === 'string'
            && typeof item?.label === 'string'
            && typeof item?.kind === 'string'
            && !item.rolledBack
          ))
          : [];
        setAppliedChangeBatch(items.length > 0 ? { applyId: data.applyId, items } : null);
      } else {
        setAppliedChangeBatch(null);
      }
    } catch {
      setAppliedChangeBatch(null);
    }
  }, [mayUseCodingTools]);

  const loadChatSession = useCallback(async (sessionId: number) => {
    setIsLoadingSession(true);
    try {
      clearSubmitQueue();
      const session = await fetchAiChatSession(sessionId);
      setLaunchEntity(null);
      launchEntityRef.current = null;
      setAttachedContextResourceIds((current) => current.filter((id) => id !== 'entity'));
      setActiveSessionId(session.id);
      activeSessionIdRef.current = session.id;
      setChatTitle(session.title);
      setTitleDraft(session.title);
      const restoredMessages = cloneChatMessages(session.messages as ChatMessage[]);
      messagesRef.current = restoredMessages;
      setMessages(restoredMessages);
      if (session.modelId) {
        setSelectedModelId(session.modelId);
      }
      setAgentCapabilityScope({
        packIds: [...session.agentCapabilityScope.packIds],
        mcpServerIds: [...session.agentCapabilityScope.mcpServerIds],
      });
      setIsHistoryPanelOpen(false);
      setIsEditingTitle(false);
      setChatEditConfirm(null);
      setIsHandoffConfirmOpen(false);
      setActiveVibeProposal(null);
      await restoreLatestApplyId(session.id);
    } catch {
      clearActiveChatSession();
    } finally {
      setIsLoadingSession(false);
    }
  }, [clearActiveChatSession, restoreLatestApplyId, clearSubmitQueue]);

  useEffect(() => {
    if (!isOpen || hasRestoredSessionRef.current) return;

    const storedSessionId = initialEndoUiState.activeSessionId;
    if (!storedSessionId) return;

    hasRestoredSessionRef.current = true;
    // A launch about a record starts its own chat (CACL-Q2); do not restore the last one over it.
    if (pendingLaunch) return;
    void loadChatSession(storedSessionId);
  }, [isOpen, loadChatSession, pendingLaunch]);

  const startTitleEdit = useCallback(() => {
    setTitleDraft(chatTitle);
    setIsEditingTitle(true);
  }, [chatTitle]);

  const cancelTitleEdit = useCallback(() => {
    setTitleDraft(chatTitle);
    setIsEditingTitle(false);
  }, [chatTitle]);

  const confirmTitleEdit = useCallback(async () => {
    const nextTitle = titleDraft.trim() || defaultChatTitle;
    setChatTitle(nextTitle);
    setTitleDraft(nextTitle);
    setIsEditingTitle(false);

    if (activeSessionIdRef.current) {
      await updateChatSessionMutation.mutateAsync({
        id: activeSessionIdRef.current,
        payload: { title: nextTitle },
      });
    }
  }, [titleDraft, updateChatSessionMutation]);

  const chatHistoryItems = chatSessionsQuery.data ?? [];

  useEffect(() => {
    if (previousUserIdRef.current !== undefined && previousUserIdRef.current !== currentUserId) {
      startNewChat();
    }
    previousUserIdRef.current = currentUserId;
  }, [currentUserId, startNewChat]);

  const chatPageContext = useMemo(
    () => buildEffectivePageContext(pageContext, attachedContextResourceIds),
    [attachedContextResourceIds, pageContext],
  );

  const agentRunPageContext = useMemo(
    () => resolveAgentRunPageContext(pageContext, attachedContextResourceIds),
    [attachedContextResourceIds, pageContext],
  );

  // #31 decision 20 — the eval ceiling of this page's kind of work, the same one the server applies.
  const autonomyEvalCeiling = useMemo(
    () => (autonomyEvalCeilings ? resolveRunAutonomyCeiling(agentRunPageContext, autonomyEvalCeilings) : undefined),
    [agentRunPageContext, autonomyEvalCeilings],
  );
  const autonomyTier = resolveChatAutonomyTier(autonomyAccess, autonomyEvalCeiling, chosenAutonomyTier);
  autonomyTierRef.current = autonomyTier;

  const chatContextResourceEnv = useMemo<ChatContextResourceEnv>(() => ({
    hasProjectNotes: Boolean(aiSettingsQuery.data?.projectNotes?.trim()),
    contextEntity: launchEntity?.ref,
  }), [aiSettingsQuery.data?.projectNotes, launchEntity]);

  const requestContextResources = useMemo(
    () => resolveChatContextResources(
      chatMode,
      attachedContextResourceIds,
      pageContext,
      chatContextResourceEnv,
    ),
    [attachedContextResourceIds, chatContextResourceEnv, chatMode, pageContext],
  );

  useEffect(() => {
    if (!isOpen || messages.length > 0 || activeSessionId) return;
    setChatMode(resolveDefaultChatMode(pageContext));
    const defaults: AiChatContextResourceId[] = isVibeStudioPageContext(pageContext)
      ? resolveDefaultAgentContextResourceIds(pageContext)
      : [...DEFAULT_CHAT_CONTEXT_RESOURCE_IDS];
    // A launched record stays attached until the user removes it (CACL-Q4).
    setAttachedContextResourceIds((current) => (
      launchEntityRef.current && current.includes('entity') ? [...defaults, 'entity'] : defaults
    ));
  }, [activeSessionId, isOpen, messages.length, pageContext]);

  // CACL — a surface launched the panel about a record: new chat titled after it, the record as a
  // removable chip, and the suggested prompt in the composer. Nothing is sent automatically.
  useEffect(() => {
    if (!isOpen || !pendingLaunch || isProcessing || isLoadingSession) return;
    // Reuse the current chat only while it is empty and unsaved; otherwise start a new one.
    if (messagesRef.current.length > 0 || activeSessionIdRef.current) {
      startNewChat();
    }
    const entity = { ref: toAiChatContextEntityRef(pendingLaunch), title: pendingLaunch.title };
    setLaunchEntity(entity);
    launchEntityRef.current = entity;
    setAttachedContextResourceIds((current) => (
      current.includes('entity') ? current : [...current, 'entity']
    ));
    setChatTitle(pendingLaunch.title);
    setTitleDraft(pendingLaunch.title);
    chatTitleRef.current = pendingLaunch.title;
    setIsEditingTitle(false);
    setIsHistoryPanelOpen(false);
    setInput(pendingLaunch.suggestedPrompt);
    consumeEndoLaunch(pendingLaunch.nonce);
  }, [isLoadingSession, isOpen, isProcessing, pendingLaunch, startNewChat]);

  const addContextResource = useCallback((id: AiChatContextResourceId) => {
    setAttachedContextResourceIds((current) => (
      current.includes(id) ? current : [...current, id]
    ));
  }, []);

  const removeContextResource = useCallback((id: AiChatContextResourceId) => {
    setAttachedContextResourceIds((current) => current.filter((item) => item !== id));
  }, []);



  const canSend = Boolean(input.trim() || pendingAttachments.length)
    && availableModels.length > 0
    && (chatMode === 'ask' || supportsAgentMode);

  const clientComponentsOpen = useBuilderAreaOpen('clientComponents');
  const handleDesignerHandoff = useCallback((item: DesignerHandoffPayload) => {
    onClose();
    const mountPrefix = resolveStudioMountPathPrefix(
      pageContext?.path?.trim() || (typeof window !== 'undefined' ? window.location.pathname : '/studio'),
    );
    navigate(buildDesignerHandoffUrl(mountPrefix, item));
  }, [navigate, onClose, pageContext?.path]);

  // #31 (decision 18) — "Open the form": the values wait in a one-time hand-off; the URL carries only its id.
  const handleOpenFormOffer = useCallback((offer: EndoFormOffer) => {
    const id = putEndoFormHandoff({ pageKey: offer.source.pageKey, endpoint: offer.endpoint, values: offer.values });
    navigate(endoFormHandoffUrl(offer.source.path, id));
  }, [navigate]);

  const handleVibeApply = useCallback(async (
    proposal: { proposalId: string; changeSets: ChangeSet[] },
    options?: { messageIndex?: number; engineeringRouting?: AgentStreamRequestRoutingEvent },
  ): Promise<boolean> => {
    if (shouldBlockPanelAutoApply(options?.engineeringRouting)) {
      showAppFeedbackToast(resolvePanelApplyBlockedReason(options?.engineeringRouting) ?? V1_DIRECT_WRITE_BLOCKED_MESSAGE, {
        type: 'warning',
      });
      return false;
    }
    setVibeApplyBusy(true);
    setVibeApplyingProposalId(proposal.proposalId);
    try {
      const res = await apiFetch('/api/ai/agent/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSessionIdRef.current ?? undefined,
          proposalId: proposal.proposalId,
          changeSets: proposal.changeSets,
          confirmOverrideWarnings: true,
          mode: chatMode === 'plan' ? 'plan' : 'agent',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('endo.agent.applyFailed'));
      }
      if (chatMode === 'agent' && typeof data.applyId === 'number') {
        const items = Array.isArray(data.appliedChanges)
          ? data.appliedChanges.filter((item: AppliedChangeItem) => (
            typeof item?.changeSetId === 'string'
            && typeof item?.label === 'string'
            && typeof item?.kind === 'string'
            && !item.rolledBack
          ))
          : [];
        setAppliedChangeBatch(items.length > 0 ? { applyId: data.applyId, items } : null);
      }
      setActiveVibeProposal(null);
      const designerHandoff = Array.isArray(data.designerHandoff)
        ? data.designerHandoff.filter((item: DesignerHandoffPayload) => (
          typeof item?.layoutId === 'string'
          && item.layoutId.trim()
          && typeof item?.name === 'string'
          && item.name.trim()
        ))
        : undefined;
      const verification = data.verification && typeof data.verification === 'object'
        && Array.isArray(data.verification.checks)
        && data.verification.checks.length > 0
        ? data.verification as PostApplyVerificationResult
        : undefined;
      const summary = typeof data.summary === 'string' ? data.summary : t('endo.agent.applySuccess');
      setMessages((current) => {
        const marked = typeof options?.messageIndex === 'number'
          ? current.map((message, index) => (
            index === options.messageIndex
              ? { ...message, vibeApplied: true, vibeVerification: verification }
              : message
          ))
          : current;
        const next = [...marked, {
          role: 'assistant' as const,
          content: summary,
          designerHandoff: designerHandoff?.length ? designerHandoff : undefined,
          vibeVerification: verification,
        }];
        messagesRef.current = next;
        return next;
      });
      // Keep the applied state across a reload.
      void persistChatSession(messagesRef.current);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : t('endo.agent.applyFailed');
      setMessages((current) => [...current, { role: 'assistant', content: `Apply failed: ${message}` }]);
      return false;
    } finally {
      setVibeApplyBusy(false);
      setVibeApplyingProposalId(null);
    }
  }, [chatMode, persistChatSession]);

  const reportPerceivedLatency = useCallback((submitStartedAtMs: number, activityKind: PerceivedActivityKind) => {
    const sample = completePerceivedLatencyTurn(submitStartedAtMs, activityKind);
    void apiFetch('/api/ai/agent/chat-latency', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: activeSessionIdRef.current ?? undefined,
        latencyMs: sample.latencyMs,
        activityKind: sample.activityKind,
      }),
    }).catch(() => undefined);
  }, []);

  const handleVibeReject = useCallback((
    proposal: { proposalId: string; changeSets: ChangeSet[] },
    reasonTag?: ProposalRejectReasonTag,
  ) => {
    setActiveVibeProposal(null);
    void apiFetch('/api/ai/agent/proposal-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: activeSessionIdRef.current ?? undefined,
        proposalId: proposal.proposalId,
        changeSetCount: proposal.changeSets.length,
        reasonTag,
      }),
    }).catch(() => undefined);
    setMessages((current) => [...current, {
      role: 'assistant',
      content: t('endo.agent.proposalRejected'),
    }]);
  }, []);

  const handleRevertProposalZone = useCallback((
    messageIndex: number,
    changeSetId: string,
    zone: DiffZone,
  ) => {
    setMessages((current) => current.map((message, index) => {
      if (index !== messageIndex || !message.vibeProposal) {
        return message;
      }

      const changeSets = message.vibeProposal.changeSets.map((changeSet) => {
        if (changeSet.id !== changeSetId || changeSet.kind !== 'file_patch' || !changeSet.beforeContent) {
          return changeSet;
        }

        const content = revertDiffZone(changeSet.beforeContent, changeSet.content, zone);
        const diffZones = computeLineDiffZones(changeSet.beforeContent, content);

        return {
          ...changeSet,
          content,
          diffZones: diffZones.length > 0 ? diffZones : undefined,
        };
      });

      return {
        ...message,
        vibeProposal: {
          ...message.vibeProposal,
          changeSets,
        },
      };
    }));
  }, []);

  const handleSemanticPlanApproval = useCallback(async (bindingId: string, messageIndex: number) => {
    setPlanApprovalBusy(true);
    try {
      const res = await apiFetch('/api/ai/agent/plan-approval', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bindingId, execute: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('endo.agent.planApprovalFailed'));
      }

      setMessages((current) => current.map((message, index) => {
        if (index !== messageIndex || !message.engineeringPipeline) {
          return message;
        }

        const execution = data.execution && typeof data.execution === 'object'
          ? data.execution as {
            workspaceId?: string;
            revisionId?: string;
            executedNodeCount?: number;
            failedNodeCount?: number;
            reconciledNodeCount?: number;
            verificationRunId?: string;
            deployable?: boolean;
            verificationPassCount?: number;
            verificationFailCount?: number;
            promotionRunId?: string;
            promotionState?: EngineeringPipelineViewModel['promotionState'];
            promotionPreflightOk?: boolean;
            packageSnapshotId?: string;
            packageRoundtripValidated?: boolean;
            runtimeActivatedCount?: number;
            runtimeActivationFailedCount?: number;
            checkpointId?: string;
            changeSetId?: string;
            revisionFingerprint?: string;
            mutationPathCount?: number;
            mutationPathPreview?: string[];
            workspaceStorageKind?: EngineeringPipelineViewModel['workspaceStorageKind'];
            verifiedNodeCount?: number;
            revisionNumber?: number;
            parentRevisionId?: string;
            workspaceState?: EngineeringPipelineViewModel['workspaceState'];
            revisionState?: EngineeringPipelineViewModel['revisionState'];
            workspaceLineageLabel?: string;
            failedRevisionId?: string;
            repairRevisionId?: string;
            repairRevisionNumber?: number;
            changeGraphVerifiedCount?: number;
            changeGraphFailedCount?: number;
            verificationGraderSummary?: EngineeringPipelineViewModel['verificationGraderSummary'];
            designerHandoff?: DesignerHandoffPayload[];
          }
          : undefined;

        const designerHandoff = execution?.designerHandoff?.length
          ? execution.designerHandoff
          : message.designerHandoff;

        const approvalKind = typeof data.approvalKind === 'string' ? data.approvalKind : 'semantic_plan';
        const isPromotionApproval = approvalKind === 'promotion';

        return {
          ...message,
          designerHandoff,
          engineeringPipeline: {
            ...message.engineeringPipeline,
            approvalStatus: isPromotionApproval
              ? message.engineeringPipeline.approvalStatus
              : 'approved',
            promotionApprovalRequired: isPromotionApproval
              ? false
              : message.engineeringPipeline.promotionApprovalRequired,
            promotionApprovalBindingId: isPromotionApproval
              ? undefined
              : message.engineeringPipeline.promotionApprovalBindingId,
            requiresApproval: isPromotionApproval
              ? false
              : message.engineeringPipeline.requiresApproval,
            workspaceId: execution?.workspaceId ?? message.engineeringPipeline.workspaceId,
            revisionId: execution?.revisionId ?? message.engineeringPipeline.revisionId,
            executedNodeCount: execution?.executedNodeCount ?? message.engineeringPipeline.executedNodeCount,
            failedNodeCount: execution?.failedNodeCount ?? message.engineeringPipeline.failedNodeCount,
            reconciledNodeCount: execution?.reconciledNodeCount ?? message.engineeringPipeline.reconciledNodeCount,
            verificationRunId: execution?.verificationRunId ?? message.engineeringPipeline.verificationRunId,
            deployable: execution?.deployable ?? message.engineeringPipeline.deployable,
            verificationPassCount: execution?.verificationPassCount ?? message.engineeringPipeline.verificationPassCount,
            verificationFailCount: execution?.verificationFailCount ?? message.engineeringPipeline.verificationFailCount,
            promotionRunId: execution?.promotionRunId ?? message.engineeringPipeline.promotionRunId,
            promotionState: execution?.promotionState ?? message.engineeringPipeline.promotionState,
            promotionPreflightOk: execution?.promotionPreflightOk ?? message.engineeringPipeline.promotionPreflightOk,
            packageSnapshotId: execution?.packageSnapshotId ?? message.engineeringPipeline.packageSnapshotId,
            packageRoundtripValidated: execution?.packageRoundtripValidated ?? message.engineeringPipeline.packageRoundtripValidated,
            runtimeActivatedCount: execution?.runtimeActivatedCount ?? message.engineeringPipeline.runtimeActivatedCount,
            runtimeActivationFailedCount: execution?.runtimeActivationFailedCount ?? message.engineeringPipeline.runtimeActivationFailedCount,
            checkpointId: execution?.checkpointId ?? message.engineeringPipeline.checkpointId,
            changeSetId: execution?.changeSetId ?? message.engineeringPipeline.changeSetId,
            revisionFingerprint: execution?.revisionFingerprint ?? message.engineeringPipeline.revisionFingerprint,
            mutationPathCount: execution?.mutationPathCount ?? message.engineeringPipeline.mutationPathCount,
            mutationPathPreview: execution?.mutationPathPreview ?? message.engineeringPipeline.mutationPathPreview,
            workspaceStorageKind: execution?.workspaceStorageKind ?? message.engineeringPipeline.workspaceStorageKind,
            verifiedNodeCount: execution?.verifiedNodeCount ?? message.engineeringPipeline.verifiedNodeCount,
            revisionNumber: execution?.revisionNumber ?? message.engineeringPipeline.revisionNumber,
            parentRevisionId: execution?.parentRevisionId ?? message.engineeringPipeline.parentRevisionId,
            workspaceState: execution?.workspaceState ?? message.engineeringPipeline.workspaceState,
            revisionState: execution?.revisionState ?? message.engineeringPipeline.revisionState,
            workspaceLineageLabel: execution?.workspaceLineageLabel ?? message.engineeringPipeline.workspaceLineageLabel,
            failedRevisionId: execution?.failedRevisionId ?? message.engineeringPipeline.failedRevisionId,
            repairRevisionId: execution?.repairRevisionId ?? message.engineeringPipeline.repairRevisionId,
            repairRevisionNumber: execution?.repairRevisionNumber ?? message.engineeringPipeline.repairRevisionNumber,
            changeGraphVerifiedCount: execution?.changeGraphVerifiedCount ?? message.engineeringPipeline.changeGraphVerifiedCount,
            changeGraphFailedCount: execution?.changeGraphFailedCount ?? message.engineeringPipeline.changeGraphFailedCount,
            verificationGraderSummary: execution?.verificationGraderSummary ?? message.engineeringPipeline.verificationGraderSummary,
          },
        };
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : t('endo.agent.planApprovalFailed');
      setMessages((current) => [...current, { role: 'assistant', content: `Plan approval failed: ${message}` }]);
    } finally {
      setPlanApprovalBusy(false);
    }
  }, []);

  const handleRepairRevisionExecute = useCallback(async (messageIndex: number) => {
    const pipeline = messages[messageIndex]?.engineeringPipeline;
    const bindingId = pipeline?.approvalBindingId;
    const workspaceId = pipeline?.workspaceId;
    const repairRevisionId = pipeline?.repairRevisionId;

    if (!bindingId || !workspaceId || !repairRevisionId) {
      setMessages((current) => [...current, {
        role: 'assistant',
        content: t('endo.agent.repairRequiresPlan'),
      }]);
      return;
    }

    setRepairExecuteBusy(true);
    try {
      const res = await apiFetch('/api/ai/agent/plan-repair-execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bindingId, workspaceId, repairRevisionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('endo.agent.repairFailed'));
      }

      setMessages((current) => current.map((message, index) => {
        if (index !== messageIndex || !message.engineeringPipeline) {
          return message;
        }

        const execution = data.execution && typeof data.execution === 'object'
          ? data.execution as {
            workspaceId?: string;
            revisionId?: string;
            executedNodeCount?: number;
            failedNodeCount?: number;
            reconciledNodeCount?: number;
            verificationRunId?: string;
            deployable?: boolean;
            verificationPassCount?: number;
            verificationFailCount?: number;
            promotionRunId?: string;
            promotionState?: EngineeringPipelineViewModel['promotionState'];
            promotionPreflightOk?: boolean;
            packageSnapshotId?: string;
            packageRoundtripValidated?: boolean;
            runtimeActivatedCount?: number;
            runtimeActivationFailedCount?: number;
            checkpointId?: string;
            changeSetId?: string;
            revisionFingerprint?: string;
            mutationPathCount?: number;
            mutationPathPreview?: string[];
            workspaceStorageKind?: EngineeringPipelineViewModel['workspaceStorageKind'];
            verifiedNodeCount?: number;
            revisionNumber?: number;
            parentRevisionId?: string;
            workspaceState?: EngineeringPipelineViewModel['workspaceState'];
            revisionState?: EngineeringPipelineViewModel['revisionState'];
            workspaceLineageLabel?: string;
            failedRevisionId?: string;
            repairRevisionId?: string;
            repairRevisionNumber?: number;
            repairReExecuted?: boolean;
            changeGraphVerifiedCount?: number;
            changeGraphFailedCount?: number;
            verificationGraderSummary?: EngineeringPipelineViewModel['verificationGraderSummary'];
          }
          : undefined;

        return {
          ...message,
          engineeringPipeline: {
            ...message.engineeringPipeline,
            workspaceId: execution?.workspaceId ?? message.engineeringPipeline.workspaceId,
            revisionId: execution?.revisionId ?? message.engineeringPipeline.revisionId,
            executedNodeCount: execution?.executedNodeCount ?? message.engineeringPipeline.executedNodeCount,
            failedNodeCount: execution?.failedNodeCount ?? message.engineeringPipeline.failedNodeCount,
            reconciledNodeCount: execution?.reconciledNodeCount ?? message.engineeringPipeline.reconciledNodeCount,
            verificationRunId: execution?.verificationRunId ?? message.engineeringPipeline.verificationRunId,
            deployable: execution?.deployable ?? message.engineeringPipeline.deployable,
            verificationPassCount: execution?.verificationPassCount ?? message.engineeringPipeline.verificationPassCount,
            verificationFailCount: execution?.verificationFailCount ?? message.engineeringPipeline.verificationFailCount,
            promotionRunId: execution?.promotionRunId ?? message.engineeringPipeline.promotionRunId,
            promotionState: execution?.promotionState ?? message.engineeringPipeline.promotionState,
            promotionPreflightOk: execution?.promotionPreflightOk ?? message.engineeringPipeline.promotionPreflightOk,
            packageSnapshotId: execution?.packageSnapshotId ?? message.engineeringPipeline.packageSnapshotId,
            packageRoundtripValidated: execution?.packageRoundtripValidated ?? message.engineeringPipeline.packageRoundtripValidated,
            runtimeActivatedCount: execution?.runtimeActivatedCount ?? message.engineeringPipeline.runtimeActivatedCount,
            runtimeActivationFailedCount: execution?.runtimeActivationFailedCount ?? message.engineeringPipeline.runtimeActivationFailedCount,
            checkpointId: execution?.checkpointId ?? message.engineeringPipeline.checkpointId,
            changeSetId: execution?.changeSetId ?? message.engineeringPipeline.changeSetId,
            revisionFingerprint: execution?.revisionFingerprint ?? message.engineeringPipeline.revisionFingerprint,
            mutationPathCount: execution?.mutationPathCount ?? message.engineeringPipeline.mutationPathCount,
            mutationPathPreview: execution?.mutationPathPreview ?? message.engineeringPipeline.mutationPathPreview,
            workspaceStorageKind: execution?.workspaceStorageKind ?? message.engineeringPipeline.workspaceStorageKind,
            verifiedNodeCount: execution?.verifiedNodeCount ?? message.engineeringPipeline.verifiedNodeCount,
            revisionNumber: execution?.revisionNumber ?? message.engineeringPipeline.revisionNumber,
            parentRevisionId: execution?.parentRevisionId ?? message.engineeringPipeline.parentRevisionId,
            workspaceState: execution?.workspaceState ?? message.engineeringPipeline.workspaceState,
            revisionState: execution?.revisionState ?? message.engineeringPipeline.revisionState,
            workspaceLineageLabel: execution?.workspaceLineageLabel ?? message.engineeringPipeline.workspaceLineageLabel,
            failedRevisionId: execution?.failedRevisionId ?? message.engineeringPipeline.failedRevisionId,
            repairRevisionId: execution?.repairRevisionId ?? message.engineeringPipeline.repairRevisionId,
            repairRevisionNumber: execution?.repairRevisionNumber ?? message.engineeringPipeline.repairRevisionNumber,
            repairReExecuted: execution?.repairReExecuted ?? message.engineeringPipeline.repairReExecuted,
            changeGraphVerifiedCount: execution?.changeGraphVerifiedCount ?? message.engineeringPipeline.changeGraphVerifiedCount,
            changeGraphFailedCount: execution?.changeGraphFailedCount ?? message.engineeringPipeline.changeGraphFailedCount,
            verificationGraderSummary: execution?.verificationGraderSummary ?? message.engineeringPipeline.verificationGraderSummary,
          },
        };
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : t('endo.agent.repairFailed');
      setMessages((current) => [...current, { role: 'assistant', content: `Repair re-execute failed: ${message}` }]);
    } finally {
      setRepairExecuteBusy(false);
    }
  }, [messages]);

  const handleRejectChange = useCallback(async (changeSetId: string, reasonTag?: ProposalRejectReasonTag) => {
    if (!appliedChangeBatch) return;
    setVibeApplyBusy(true);
    setRejectingChangeSetId(changeSetId);
    try {
      const res = await apiFetch('/api/ai/agent/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSessionIdRef.current ?? undefined,
          applyId: appliedChangeBatch.applyId,
          changeSetIds: [changeSetId],
          reasonTag,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('endo.agent.rejectFailed'));
      }
      const remaining = Array.isArray(data.appliedChanges)
        ? data.appliedChanges.filter((item: AppliedChangeItem) => (
          typeof item?.changeSetId === 'string'
          && typeof item?.label === 'string'
          && !item.rolledBack
        ))
        : appliedChangeBatch.items.filter((item) => item.changeSetId !== changeSetId);
      if (remaining.length === 0 || data.allRolledBack === true) {
        setAppliedChangeBatch(null);
      } else {
        setAppliedChangeBatch({
          applyId: appliedChangeBatch.applyId,
          items: remaining,
        });
      }
      setMessages((current) => [...current, {
        role: 'assistant',
        content: typeof data.summary === 'string' ? data.summary : t('endo.agent.rejectSummary'),
      }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : t('endo.agent.rejectFailed');
      setMessages((current) => [...current, { role: 'assistant', content: `Reject changes failed: ${message}` }]);
    } finally {
      setVibeApplyBusy(false);
      setRejectingChangeSetId(null);
    }
  }, [appliedChangeBatch]);

  const handleRevertAppliedZone = useCallback(async (changeSetId: string, zone: FileDiffZone) => {
    if (!appliedChangeBatch) return;
    const zoneId = `${changeSetId}:${zone.startLine}-${zone.endLine}`;
    setVibeApplyBusy(true);
    setRejectingZoneKey(zoneId);
    try {
      const res = await apiFetch('/api/ai/agent/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeSessionIdRef.current ?? undefined,
          applyId: appliedChangeBatch.applyId,
          diffZoneRollbacks: [{ changeSetId, zones: [zone] }],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('endo.agent.zoneRevertFailed'));
      }
      const remaining = Array.isArray(data.appliedChanges)
        ? data.appliedChanges.filter((item: AppliedChangeItem) => (
          typeof item?.changeSetId === 'string'
          && typeof item?.label === 'string'
          && !item.rolledBack
        ))
        : appliedChangeBatch.items;
      if (remaining.length === 0 || data.allRolledBack === true) {
        setAppliedChangeBatch(null);
      } else {
        setAppliedChangeBatch({
          applyId: appliedChangeBatch.applyId,
          items: remaining,
        });
      }
      setMessages((current) => [...current, {
        role: 'assistant',
        content: typeof data.summary === 'string' ? data.summary : t('endo.agent.zoneReverted'),
      }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : t('endo.agent.zoneRevertFailed');
      setMessages((current) => [...current, { role: 'assistant', content: `Zone revert failed: ${message}` }]);
    } finally {
      setVibeApplyBusy(false);
      setRejectingZoneKey(null);
    }
  }, [appliedChangeBatch]);

  useEffect(() => {
    if (!selectedModelId && defaultModelId) {
      setSelectedModelId(defaultModelId);
      return;
    }
    if (
      selectedModelId
      && availableModels.length > 0
      && !availableModels.some((model) => model.id === selectedModelId)
    ) {
      setSelectedModelId(defaultModelId);
    }
  }, [availableModels, defaultModelId, selectedModelId]);

  const scrollToBottom = () => {
    if (messagesEndRef.current && messagesEndRef.current.parentElement) {
      messagesEndRef.current.parentElement.scrollTop = messagesEndRef.current.parentElement.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isProcessing, isOpen]);

  const executeChatTurn = useCallback(async ({
    userMessageIndex,
    baseMessages,
    trimmedInput,
    effectiveChatMode,
    submitContextResources,
    agentPlanActMode: turnPlanActMode,
  }: ChatTurnRequest) => {
    const userTurnSnapshot: ChatMessage = sanitizeUserMessageForUi({
      role: 'user',
      content: trimmedInput,
      attachments: cloneAgentMessageAttachments(baseMessages[userMessageIndex]?.attachments),
    });
    const pinnedBaseMessages = pinUserTurnSnapshot(
      cloneChatMessages(baseMessages),
      userMessageIndex,
      userTurnSnapshot,
    );
    const newMessages = pinnedBaseMessages;
    if (!newMessages.some((message) => message.role === 'user')) {
      return;
    }

    const messagesForApi = newMessages.map((message, index) => (
      index === userMessageIndex && message.role === 'user' ? userTurnSnapshot : message
    ));
    const serializedMessages = messagesForApi
      .filter((message): message is ChatMessage & { role: 'user' | 'assistant' | 'system' } => (
        message.role === 'user' || message.role === 'assistant' || message.role === 'system'
      ))
      .filter((message) => message.content.trim().length > 0 || (message.attachments?.length ?? 0) > 0)
      .map((message) => ({
        role: message.role,
        content: message.content,
        attachments: cloneAgentMessageAttachments(message.attachments),
      }));

    messagesRef.current = pinnedBaseMessages;
    setMessages(pinnedBaseMessages);
    const useStreaming = Boolean(selectedModel?.capabilities.streaming);

    const useAgentStream = effectiveChatMode === 'agent'
      || effectiveChatMode === 'plan'
      || (effectiveChatMode === 'ask' && supportsAgentMode);

    if (useStreaming && effectiveChatMode === 'ask' && !supportsAgentMode) {
      applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => [
        ...prefix,
        { role: 'assistant', content: '', agentThinking: t('endo.agent.thinking') },
      ]);
    }

    let finalMessages = newMessages;
    let responseText = '';
    const textDeltas = createTextDeltaBuffer((text) => {
      applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
        updateTurnAssistantMessage(prefix, (last) => ({
          ...last,
          // Without a thinking line the steps keep their identity, so the text already shown does not render again.
          ...(useAgentStream && last.agentThinking ? { toolSteps: archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking) } : {}),
          agentThinking: undefined,
          content: (last.content || '') + text,
        }))
      ));
    });

    const finalizeTurnMessages = (turnMessages: ChatMessage[]) => (
      enrichAskModeAssistantWithAgentSuggestion(turnMessages, {
        effectiveChatMode,
        userPrompt: trimmedInput,
        supportsAgentMode,
      })
    );

    const turnAbort = new AbortController();
    turnAbortRef.current = turnAbort;
    agentRunIdRef.current = null;

    try {
      if (useAgentStream) {
        let vibePlan: AgentPlanPayload | undefined;
        let vibeProposal: { proposalId: string; changeSets: ChangeSet[] } | undefined;
        let engineeringRouting: AgentStreamRequestRoutingEvent | undefined;
        let engineeringPipeline: AgentStreamEngineeringPipelineEvent | undefined;
        let vibeValidation: { ok: boolean; violations: ProposalViolation[] } | undefined;
        let latestToolSteps: AgentToolStep[] | undefined;
        let turnTelemetry: ChatMessage['turnTelemetry'];

        const agentAssistantMessage: ChatMessage = {
          role: 'assistant',
          content: '',
          toolSteps: [],
          agentThinking: effectiveChatMode === 'plan'
            ? t('endo.agent.startingPlan')
            : effectiveChatMode === 'ask'
              ? t('endo.agent.investigating')
              : t('endo.agent.starting'),
        };

        applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => [
          ...prefix,
          agentAssistantMessage,
        ]);
        setAgentMcpWarnings([]);

        let pipelineDesignerHandoff: DesignerHandoffPayload[] | undefined;

        const result = await streamAiAgentRun(
          {
            mode: effectiveChatMode,
            sessionId: activeSessionIdRef.current ?? undefined,
            messages: newMessages.map((message) => ({
              role: message.role,
              content: message.content,
              attachments: message.attachments?.map((attachment) => ({ ...attachment })),
            })),
            modelId: activeModelId || undefined,
            pageContext: agentRunPageContext,
            contextResources: submitContextResources,
            contextEntity: submitContextResources.includes('entity')
              ? launchEntityRef.current?.ref
              : undefined,
            enabledMcpServerIds: effectiveChatMode === 'agent' ? agentCapabilityScope.mcpServerIds : undefined,
            enabledCapabilityPackIds: effectiveChatMode === 'agent' ? agentCapabilityScope.packIds : undefined,
            agentPlanActMode: effectiveChatMode === 'agent' ? turnPlanActMode : undefined,
            autonomyTier: effectiveChatMode === 'agent' ? autonomyTierRef.current : undefined,
            cultureId: cultureRef.current?.cultureId,
            timeZone: cultureRef.current?.timezone,
          },
          {
            signal: turnAbort.signal,
            onEvent: (event) => {
              if (event.type === 'text_delta') {
                responseText += event.text;
                textDeltas.push(event.text);
                return;
              }
              textDeltas.flush();
              if (event.type === 'run_started') {
                agentRunIdRef.current = event.runId;
              } else if (event.type === 'turn_profile') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    turnProfileLabel: event.label,
                  }))
                ));
              } else if (event.type === 'request_routing') {
                engineeringRouting = event;
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    engineeringRouting: event,
                    toolSteps: archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking),
                    agentThinking: undefined,
                  }))
                ));
              } else if (event.type === 'engineering_pipeline') {
                engineeringPipeline = event;
                if (event.designerHandoff?.length) {
                  pipelineDesignerHandoff = event.designerHandoff;
                }
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    engineeringPipeline: event,
                    toolSteps: archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking),
                    agentThinking: undefined,
                  }))
                ));
              } else if (event.type === 'task_decomposition') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    taskDecomposition: event.decomposition,
                    toolSteps: archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking),
                    agentThinking: undefined,
                  }))
                ));
              } else if (event.type === 'change_plan') {
                vibePlan = event.plan;
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    vibePlan: event.plan,
                    toolSteps: archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking),
                    agentThinking: undefined,
                  }))
                ));
              } else if (event.type === 'thinking') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => {
                    // Keep prior internal status lines in the timeline (not just the latest).
                    const steps = archiveAgentThinkingIntoSteps(
                      last.toolSteps,
                      last.agentThinking && last.agentThinking !== event.status
                        ? last.agentThinking
                        : undefined,
                    );
                    return {
                      ...last,
                      agentThinking: event.status,
                      toolSteps: steps,
                    };
                  })
                ));
              } else if (event.type === 'tool_start') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => {
                    const steps = archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking);
                    const existingIndex = steps.findIndex((step) => step.id === event.toolCallId);
                    const nextStep: AgentToolStep = {
                      id: event.toolCallId,
                      name: event.name,
                      args: event.args,
                      status: 'running',
                      activityTitle: event.activityTitle,
                      intention: event.intention,
                      argsOneLiner: formatAgentActivityArgsOneLiner(event.name, event.args),
                    };
                    if (existingIndex >= 0) {
                      steps[existingIndex] = nextStep;
                    } else {
                      steps.push(nextStep);
                    }
                    latestToolSteps = steps;
                    return { ...last, agentThinking: undefined, toolSteps: steps };
                  })
                ));
              } else if (event.type === 'activity_note') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => {
                    const steps = archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking);
                    steps.push({
                      id: `note-${event.noteKind}-${steps.length}`,
                      name: event.noteKind,
                      args: {},
                      status: 'done',
                      activityTitle: event.title,
                      intention: event.detail,
                      argsOneLiner: event.detail,
                    });
                    latestToolSteps = steps;
                    return { ...last, agentThinking: undefined, toolSteps: steps };
                  })
                ));
              } else if (event.type === 'agent_repair') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => {
                    const steps = archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking);
                    steps.push({
                      id: `repair-${steps.length}`,
                      name: 'agent_repair',
                      args: {},
                      status: 'running',
                      activityTitle: event.activityTitle,
                      intention: event.intention,
                      argsOneLiner: event.detail,
                    });
                    latestToolSteps = steps;
                    return { ...last, agentThinking: undefined, toolSteps: steps };
                  })
                ));
              } else if (event.type === 'todo_update') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    agentTodos: event.todos,
                    toolSteps: archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking),
                    agentThinking: undefined,
                  }))
                ));
              } else if (event.type === 'approval_request') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    approvalRequests: [
                      ...(last.approvalRequests ?? []).filter((item) => item.approvalId !== event.approvalId),
                      { approvalId: event.approvalId, kind: event.kind, subject: event.subject, detail: event.detail, titleKey: event.titleKey, titleTexts: event.titleTexts, form: event.form },
                    ],
                  }))
                ));
              } else if (event.type === 'form_offer') {
                const offer: EndoFormOffer = {
                  operationId: event.operationId,
                  titleKey: event.titleKey,
                  titleTexts: event.titleTexts,
                  source: event.source,
                  endpoint: event.endpoint,
                  values: event.values,
                };
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    formOffers: [...(last.formOffers ?? []).filter((item) => item.operationId !== offer.operationId), offer],
                  }))
                ));
              } else if (event.type === 'grant_proposal') {
                const { type: _type, ...proposal } = event;
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    grantProposals: [...(last.grantProposals ?? []).filter((item) => item.proposalId !== proposal.proposalId), proposal],
                  }))
                ));
              } else if (event.type === 'clarifying_question') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    clarifyingQuestion: {
                      question: event.question,
                      options: event.options,
                      reason: event.reason,
                    },
                    content: last.content?.trim()
                      ? `${last.content}\n\n${event.question}`
                      : event.question,
                    toolSteps: archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking),
                    agentThinking: undefined,
                  }))
                ));
              } else if (event.type === 'iteration_limit') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    iterationLimitOffer: {
                      message: event.message,
                      iterationCount: event.iterationCount,
                    },
                    content: last.content?.trim() || event.message,
                    toolSteps: archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking),
                    agentThinking: undefined,
                  }))
                ));
              } else if (event.type === 'proposal') {
                vibeProposal = { proposalId: event.proposalId, changeSets: event.changeSets };
                setActiveVibeProposal(vibeProposal);
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => {
                    const steps = archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking).map((step) => (
                      step.name === 'agent_repair' && step.status === 'running'
                        ? { ...step, status: 'done' as const }
                        : step
                    ));
                    latestToolSteps = steps;
                    return {
                      ...last,
                      vibeProposal,
                      agentThinking: undefined,
                      toolSteps: steps,
                    };
                  })
                ));
              } else if (event.type === 'validation_result') {
                vibeValidation = { ok: event.ok, violations: event.violations };
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => ({
                    ...last,
                    vibeValidation,
                    toolSteps: archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking),
                    agentThinking: undefined,
                  }))
                ));
              } else if (event.type === 'tool_result') {
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => {
                    const steps = (last.toolSteps ?? []).map((step) => (
                      step.id === event.toolCallId
                        ? {
                          ...step,
                          status: event.result.ok ? 'done' as const : 'error' as const,
                          result: event.result,
                        }
                        : step
                    ));
                    latestToolSteps = steps;
                    return { ...last, toolSteps: steps };
                  })
                ));
              } else if (event.type === 'mcp_warning') {
                const warningText = `${event.serverLabel}: ${event.message}`;
                setAgentMcpWarnings((current) => (
                  current.includes(warningText) ? current : [...current, warningText]
                ));
              } else if (event.type === 'done') {
                turnTelemetry = {
                  tokensEstimate: event.tokensEstimate,
                  tokensBudget: event.tokensBudget,
                  retrievalOperationCount: event.retrievalOperationCount,
                  draftToolCount: event.draftToolCount,
                  iterationCount: event.iterationCount,
                };
                applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
                  updateTurnAssistantMessage(prefix, (last) => {
                    const steps = archiveAgentThinkingIntoSteps(last.toolSteps, last.agentThinking);
                    latestToolSteps = steps;
                    return {
                      ...last,
                      turnTelemetry,
                      toolSteps: steps,
                      agentThinking: undefined,
                    };
                  })
                ));
              }
            },
          },
        );

        textDeltas.flush();
        responseText = result.text || responseText;
        const liveAssistant = messagesRef.current[userMessageIndex + 1];
        const liveToolSteps = liveAssistant?.role === 'assistant'
          ? (liveAssistant.toolSteps ?? latestToolSteps ?? agentAssistantMessage.toolSteps)
          : (latestToolSteps ?? agentAssistantMessage.toolSteps);
        finalMessages = finalizeTurnMessages([...newMessages, {
          role: 'assistant' as const,
          content: responseText,
          toolSteps: liveToolSteps,
          turnProfileLabel: liveAssistant?.role === 'assistant' ? liveAssistant.turnProfileLabel : undefined,
          taskDecomposition: liveAssistant?.role === 'assistant'
            ? liveAssistant.taskDecomposition
            : undefined,
          agentTodos: liveAssistant?.role === 'assistant' ? liveAssistant.agentTodos : undefined,
          vibePlan,
          vibeProposal,
          vibeValidation,
          engineeringRouting,
          engineeringPipeline,
          designerHandoff: pipelineDesignerHandoff,
          turnTelemetry,
        }]);
        const persistedMessages = commitPinnedTurnToRef(
          messagesRef,
          setMessages,
          userMessageIndex,
          userTurnSnapshot,
          finalMessages,
        );

        // #201 — no auto-apply: the user reviews the proposal and presses Accept (or Reject).
      } else if (useStreaming) {
        const result = await sendAiChatStream(
          {
            messages: serializedMessages,
            modelId: activeModelId || undefined,
            sessionId: activeSessionIdRef.current ?? undefined,
            pageContext: chatPageContext,
            contextResources: submitContextResources,
            contextEntity: submitContextResources.includes('entity')
              ? launchEntityRef.current?.ref
              : undefined,
          },
          {
            onDelta: (delta) => {
              responseText += delta;
              textDeltas.push(delta);
            },
          },
        );
        textDeltas.flush();
        responseText = result.text || responseText;
        finalMessages = finalizeTurnMessages([...newMessages, { role: 'assistant', content: responseText }]);
        const persistedMessages = commitPinnedTurnToRef(
          messagesRef,
          setMessages,
          userMessageIndex,
          userTurnSnapshot,
          finalMessages,
        );
      } else {
        const res = await apiFetch('/api/ai/chat', {
          method: 'POST',
          signal: turnAbort.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: serializedMessages,
            modelId: activeModelId || undefined,
            pageContext: chatPageContext,
            contextResources: submitContextResources,
            contextEntity: submitContextResources.includes('entity')
              ? launchEntityRef.current?.ref
              : undefined,
          }),
        });

        const data = await res.json().catch(() => ({}));

        if (res.ok) {
          responseText = data.text;
          finalMessages = finalizeTurnMessages([...newMessages, { role: 'assistant', content: data.text }]);
        } else if (res.status === 403) {
          finalMessages = [...newMessages, { role: 'assistant', content: `Error: ${typeof data.error === 'string' && data.error ? data.error : 'Forbidden.'}` }];
        } else {
          const connectionError = classifyConnectionError(`${res.status} ${data.error || res.statusText || ''}`);
          finalMessages = [...newMessages, { role: 'assistant', content: '', connectionError }];
        }
        const persistedMessages = commitPinnedTurnToRef(
          messagesRef,
          setMessages,
          userMessageIndex,
          userTurnSnapshot,
          finalMessages,
        );
      }

      const persistedMessages = (() => {
        const committed = commitTurnMessages(messagesRef.current, userMessageIndex, finalMessages);
        const next = committed.map((message, index) => (
          index === userMessageIndex ? userTurnSnapshot : message
        ));
        messagesRef.current = next;
        setMessages(next);
        return next;
      })();
      if (persistedMessages.some((message) => message.role === 'user')) {
        const autoTitle = chatTitleRef.current === defaultChatTitle
          ? generateChatTitleFromMessage(trimmedInput)
          : chatTitleRef.current;
        if (autoTitle !== chatTitleRef.current) {
          setChatTitle(autoTitle);
          setTitleDraft(autoTitle);
        }
        await persistChatSession(persistedMessages, { title: autoTitle });
      }
    } catch (error: unknown) {
      // #31 — a turn the user stopped keeps what it produced and is marked stopped, not failed.
      textDeltas.flush();
      const stopped = turnAbort.signal.aborted;
      const message = error instanceof Error ? error.message : 'Request failed.';
      const turnEnd: Pick<ChatMessage, 'connectionError' | 'stoppedByUser'> = stopped
        ? { stoppedByUser: true }
        : { connectionError: classifyConnectionError(message) };
      // Keep internal EndO activity on the same bubble — only attach the API error.
      applyPinnedTurnUpdate(messagesRef, setMessages, userMessageIndex, userTurnSnapshot, (prefix) => (
        updateTurnAssistantMessage(prefix, (last) => ({
          ...last,
          ...turnEnd,
          agentThinking: undefined,
          toolSteps: preserveActivityStepsOnConnectionFailure(
            last.toolSteps,
            last.agentThinking,
          ),
        }))
      ));
      const preservedAssistant = messagesRef.current[userMessageIndex + 1];
      finalMessages = [
        ...newMessages,
        preservedAssistant?.role === 'assistant'
          ? preservedAssistant
          : {
            role: 'assistant' as const,
            content: '',
            ...turnEnd,
          },
      ];
      const persistedMessages = (() => {
        const committed = commitTurnMessages(messagesRef.current, userMessageIndex, finalMessages);
        const next = committed.map((entry, index) => (
          index === userMessageIndex ? userTurnSnapshot : entry
        ));
        messagesRef.current = next;
        setMessages(next);
        return next;
      })();
      if (persistedMessages.some((entry) => entry.role === 'user')) {
        await persistChatSession(persistedMessages);
      }
    } finally {
      if (turnAbortRef.current === turnAbort) {
        turnAbortRef.current = null;
        agentRunIdRef.current = null;
      }
    }
  }, [
    activeModelId,
    agentCapabilityScope.packIds,
    agentCapabilityScope.mcpServerIds,
    agentRunPageContext,
    chatPageContext,
    handleVibeApply,
    persistChatSession,
    selectedModel?.capabilities.streaming,
    sendAiChatStream,
    supportsAgentMode,
  ]);

  /** #31 — Stop: tell the server to end the run, then drop the stream. */
  const handleStopTurn = useCallback(() => {
    const turnAbort = turnAbortRef.current;
    if (!turnAbort || turnAbort.signal.aborted) return;
    const runId = agentRunIdRef.current;
    if (runId) {
      void apiFetch('/api/ai/agent/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId }),
      }).catch(() => undefined);
    }
    cancelAiChatStream();
    turnAbort.abort();
  }, [cancelAiChatStream]);

  const processSubmitQueue = useCallback(async () => {
    if (submitQueueRef.current.length === 0) return;

    isProcessingRef.current = true;
    setIsProcessing(true);
    try {
      while (submitQueueRef.current.length > 0) {
        const drained = dequeueSubmitTurn(submitQueueRef.current);
        submitQueueRef.current = drained.queue;
        const next = drained.turn;
        if (!next) break;
        setQueuedSubmitCount(submitQueueRef.current.length);
        const baseMessages = messagesRef.current.slice(0, next.userMessageIndex + 1);
        if (!baseMessages.some((message) => message.role === 'user')) {
          continue;
        }
        await executeChatTurn({ ...next, baseMessages });
      }
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  }, [executeChatTurn]);

  const submitAgentContinuation = useCallback(async (continuationText: string) => {
    if (availableModels.length === 0 || isProcessingRef.current) return;

    const effectiveChatMode = chatMode;
    const submitContextResources = resolveChatContextResources(
      effectiveChatMode,
      attachedContextResourceIds,
      pageContext,
      chatContextResourceEnv,
    );
    const userTurnSnapshot: ChatMessage = sanitizeUserMessageForUi({
      role: 'user',
      content: continuationText,
    });
    const userMessageIndex = messagesRef.current.length;
    const baseMessages = pinUserTurnSnapshot(
      cloneChatMessages([...messagesRef.current, userTurnSnapshot]),
      userMessageIndex,
      userTurnSnapshot,
    );
    messagesRef.current = baseMessages;
    setMessages(baseMessages);

    const draftTitle = chatTitleRef.current === defaultChatTitle
      ? generateChatTitleFromMessage(continuationText)
      : chatTitleRef.current;
    if (draftTitle !== chatTitleRef.current) {
      setChatTitle(draftTitle);
      setTitleDraft(draftTitle);
    }
    const saved = persistChatSession(baseMessages, { title: draftTitle }).catch(() => undefined);

    isProcessingRef.current = true;
    setIsProcessing(true);
    try {
      // The server keeps the trust state of a chat by session id, so the first turn waits for it.
      if (!activeSessionIdRef.current) await saved;
      await executeChatTurn({
        userMessageIndex,
        baseMessages,
        trimmedInput: continuationText,
        effectiveChatMode,
        submitContextResources,
        agentPlanActMode: effectiveChatMode === 'agent' ? agentPlanActModeRef.current : undefined,
      });
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
      void processSubmitQueue();
    }
  }, [
    attachedContextResourceIds,
    availableModels.length,
    chatContextResourceEnv,
    chatMode,
    executeChatTurn,
    pageContext,
    persistChatSession,
  ]);

  const handleContinueAgentTurn = useCallback(() => {
    void submitAgentContinuation('continue');
  }, [submitAgentContinuation]);

  const handleClarifyingReply = useCallback((answer: string) => {
    void submitAgentContinuation(answer.trim());
  }, [submitAgentContinuation]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;

    const trimmedInput = input.trim();
    const effectiveChatMode = chatMode;

    const pendingProposal = effectiveChatMode === 'agent'
      ? findPendingVibeProposal(messages)
      : null;
    if (pendingProposal && detectProposalConfirmIntent(trimmedInput)) {
      if (isProcessingRef.current) return;
      const userMessage: ChatMessage = { role: 'user', content: trimmedInput };
      setMessages((current) => [...current, userMessage]);
      setInput('');
      setPendingAttachments([]);
      isProcessingRef.current = true;
      setIsProcessing(true);
      try {
        await handleVibeApply(pendingProposal.proposal, { messageIndex: pendingProposal.messageIndex });
      } finally {
        isProcessingRef.current = false;
        setIsProcessing(false);
        void processSubmitQueue();
      }
      return;
    }

    const submitContextResources = resolveChatContextResources(
      effectiveChatMode,
      attachedContextResourceIds,
      pageContext,
      chatContextResourceEnv,
    );

    const outgoingAttachments = pendingAttachments.map((attachment) => ({ ...attachment }));
    const userTurnSnapshot: ChatMessage = sanitizeUserMessageForUi({
      role: 'user',
      content: trimmedInput,
      attachments: cloneAgentMessageAttachments(
        outgoingAttachments.length ? outgoingAttachments : undefined,
      ),
    });

    if (resolveChatSubmitDispatch(isProcessingRef.current) === 'queue') {
      const submitStartedAt = beginPerceivedLatencyTurn();
      const draftTitle = chatTitleRef.current === defaultChatTitle
        ? generateChatTitleFromMessage(trimmedInput)
        : chatTitleRef.current;
      setMessages((current) => {
        const echoed = appendImmediateUserEcho(current, userTurnSnapshot);
        const next = pinUserTurnSnapshot(
          echoed.nextMessages,
          echoed.userMessageIndex,
          userTurnSnapshot,
        );
        messagesRef.current = next;
        // React may call this updater twice (StrictMode); queue each echoed turn only once.
        const alreadyQueued = submitQueueRef.current.some(
          (queued) => queued.userMessageIndex === echoed.userMessageIndex,
        );
        if (!alreadyQueued) {
          submitQueueRef.current = enqueueSubmitTurn(submitQueueRef.current, {
            userMessageIndex: echoed.userMessageIndex,
            trimmedInput,
            effectiveChatMode,
            submitContextResources,
            agentPlanActMode: effectiveChatMode === 'agent' ? agentPlanActModeRef.current : undefined,
          });
        }
        setQueuedSubmitCount(submitQueueRef.current.length);
        void persistChatSession(next, { title: draftTitle });
        reportPerceivedLatency(submitStartedAt, 'user_echo');
        return next;
      });
      setInput('');
      setPendingAttachments([]);
      return;
    }

    const userMessageIndex = messages.length;
    const submitStartedAt = beginPerceivedLatencyTurn();
    const baseMessages = pinUserTurnSnapshot(
      cloneChatMessages([...messages, userTurnSnapshot]),
      userMessageIndex,
      userTurnSnapshot,
    );
    messagesRef.current = baseMessages;
    setMessages(baseMessages);
    reportPerceivedLatency(submitStartedAt, 'user_echo');
    setInput('');
    setPendingAttachments([]);

    const draftTitle = chatTitleRef.current === defaultChatTitle
      ? generateChatTitleFromMessage(trimmedInput)
      : chatTitleRef.current;
    if (draftTitle !== chatTitleRef.current) {
      setChatTitle(draftTitle);
      setTitleDraft(draftTitle);
    }
    const saved = persistChatSession(baseMessages, { title: draftTitle }).catch(() => undefined);

    isProcessingRef.current = true;
    setIsProcessing(true);

    try {
      // The server keeps the trust state of a chat by session id, so the first turn waits for it.
      if (!activeSessionIdRef.current) await saved;
      await executeChatTurn({
        userMessageIndex,
        baseMessages,
        trimmedInput,
        effectiveChatMode,
        submitContextResources,
        agentPlanActMode: effectiveChatMode === 'agent' ? agentPlanActModeRef.current : undefined,
      });
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
      void processSubmitQueue();
    }
  };

  /**
   * p-102 — Agent-mode-only alternative to `handleSubmit`: hands the turn off to a background job
   * (`/api/agent-tasks`, `agentTaskJobExecutor.ts`) instead of streaming it live. Deliberately a
   * separate, simpler path rather than a branch inside `handleSubmit`/`executeChatTurn` — those
   * carry a lot of machinery (submit queueing, SSE event handling, perceived-latency telemetry)
   * that a fire-and-forget background turn doesn't need. The result comes back later as a
   * notification + a message appended to this same chat session server-side, not through this
   * function — `isProcessing`/the submit queue are untouched so the user can keep chatting
   * normally while the background run is in flight.
   */
  const handleRunInBackground = useCallback(async () => {
    if (!canSend || chatMode !== 'agent' || backgroundTaskSubmitting) return;

    const trimmedInput = input.trim();
    const outgoingAttachments = pendingAttachments.map((attachment) => ({ ...attachment }));
    const userTurnSnapshot: ChatMessage = sanitizeUserMessageForUi({
      role: 'user',
      content: trimmedInput,
      attachments: cloneAgentMessageAttachments(
        outgoingAttachments.length ? outgoingAttachments : undefined,
      ),
    });

    const userMessageIndex = messages.length;
    const baseMessages = pinUserTurnSnapshot(
      cloneChatMessages([...messages, userTurnSnapshot]),
      userMessageIndex,
      userTurnSnapshot,
    );
    messagesRef.current = baseMessages;
    setMessages(baseMessages);
    setInput('');
    setPendingAttachments([]);

    const draftTitle = chatTitleRef.current === defaultChatTitle
      ? generateChatTitleFromMessage(trimmedInput)
      : chatTitleRef.current;
    if (draftTitle !== chatTitleRef.current) {
      setChatTitle(draftTitle);
      setTitleDraft(draftTitle);
    }

    setBackgroundTaskSubmitting(true);
    try {
      // Awaited (unlike the fire-and-forget `persistChatSession` in handleSubmit) because the
      // background job needs a real sessionId up front to write its result back into later.
      await persistChatSession(baseMessages, { title: draftTitle });
      const sessionId = activeSessionIdRef.current ?? undefined;

      const messagesForApi = baseMessages
        .filter((message): message is ChatMessage & { role: 'user' | 'assistant' | 'system' } => (
          message.role === 'user' || message.role === 'assistant' || message.role === 'system'
        ))
        .filter((message) => message.content.trim().length > 0 || (message.attachments?.length ?? 0) > 0)
        .map((message) => ({ role: message.role, content: message.content }));

      const res = await apiFetch('/api/agent-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'agent',
          sessionId,
          messages: messagesForApi,
          modelId: activeModelId || undefined,
          pageContext: agentRunPageContext,
          enabledMcpServerIds: agentCapabilityScope.mcpServerIds,
          enabledCapabilityPackIds: agentCapabilityScope.packIds,
          title: draftTitle,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : t('endo.backgroundTask.failed'));
      }

      setMessages((current) => [...current, { role: 'assistant', content: t('endo.backgroundTask.queued') }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : t('endo.backgroundTask.failed');
      setMessages((current) => [...current, { role: 'assistant', content: `${t('endo.backgroundTask.failed')} ${message}` }]);
    } finally {
      setBackgroundTaskSubmitting(false);
    }
  }, [
    activeModelId,
    agentCapabilityScope.mcpServerIds,
    agentCapabilityScope.packIds,
    agentRunPageContext,
    backgroundTaskSubmitting,
    canSend,
    chatMode,
    input,
    messages,
    pendingAttachments,
    persistChatSession,
  ]);

  /** #243 — the user confirmed a proposal card: the task starts, and its answer comes to this chat. */
  const handleStartGrantedTask = useCallback(async (proposal: GrantProposal) => {
    await persistChatSession(messagesRef.current);
    await startGrantedTask({
      proposalId: proposal.proposalId,
      title: proposal.title,
      instructions: proposal.instructions,
      ...(proposal.skillId ? { skillId: proposal.skillId } : {}),
      ...(proposal.schedule ? { schedule: proposal.schedule } : {}),
      operations: proposal.operations.map(({ operationId, preApproval }) => ({ operationId, ...(preApproval ? { preApproval } : {}) })),
      ...(activeSessionIdRef.current ? { sessionId: activeSessionIdRef.current } : {}),
      ...(activeModelId ? { modelId: activeModelId } : {}),
    });
  }, [activeModelId, persistChatSession]);

  const addPendingAttachmentsFromFiles = useCallback(async (files: File[]) => {
    if (!files.length) return;
    const nextAttachments = await filesToAttachments(files);
    if (nextAttachments.length) {
      setPendingAttachments((current) => [...current, ...nextAttachments]);
    }
  }, []);

  const handleFileChange = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = event.target.files;
    if (!selectedFiles?.length) return;
    await addPendingAttachmentsFromFiles(Array.from(selectedFiles));
    event.target.value = '';
  }, [addPendingAttachmentsFromFiles]);

  const handlePromptPaste = useCallback((event: React.ClipboardEvent<HTMLDivElement>) => {
    if (!supportsFileInput) return;
    const pastedFiles = collectClipboardFiles(event.clipboardData);
    if (!pastedFiles.length) return;
    event.preventDefault();
    void addPendingAttachmentsFromFiles(pastedFiles);
  }, [addPendingAttachmentsFromFiles, supportsFileInput]);

  const removePendingAttachment = useCallback((attachmentId: string) => {
    setPendingAttachments((current) => current.filter((attachment) => attachment.fileId !== attachmentId));
  }, []);

  const applyChatMessages = useCallback((nextMessages: ChatMessage[]) => {
    setMessages(nextMessages);
    void persistChatSession(nextMessages);
  }, [persistChatSession]);

  const handleEditMessage = useCallback((messageIndex: number) => {
    if (isProcessing) return;

    const message = messages[messageIndex];
    if (!message || message.role !== 'user') return;

    setInput(message.content);
    setPendingAttachments(message.attachments?.map((attachment) => ({ ...attachment })) ?? []);
    applyChatMessages(messages.slice(0, messageIndex));
  }, [applyChatMessages, isProcessing, messages]);

  const handleConfirmChatEdit = useCallback(() => {
    if (!chatEditConfirm) return;

    let nextMessages: ChatMessage[];
    switch (chatEditConfirm.type) {
      case 'deleteSingle':
        nextMessages = messages.filter((_, index) => index !== chatEditConfirm.messageIndex);
        break;
      case 'truncateAfter':
        nextMessages = messages.slice(0, chatEditConfirm.messageIndex + 1);
        break;
      case 'truncateFrom':
        nextMessages = messages.slice(0, chatEditConfirm.messageIndex);
        break;
      default:
        return;
    }

    setChatEditConfirm(null);
    applyChatMessages(nextMessages);
  }, [applyChatMessages, chatEditConfirm, messages]);

  const handleRequestDeleteChatHistory = useCallback((session: { id: number; title: string }) => {
    setChatHistoryDeleteError(null);
    setChatHistoryDeleteTarget(session);
  }, []);

  const handleConfirmDeleteChatHistory = useCallback(async () => {
    if (!chatHistoryDeleteTarget) return;

    const { id } = chatHistoryDeleteTarget;
    setChatHistoryDeleteError(null);

    try {
      const { response } = await deleteChatSessionMutation.mutateAsync(id);
      if (!response.ok) {
        throw new Error(`Failed to delete chat (HTTP ${response.status}).`);
      }

      setChatHistoryDeleteTarget(null);
      if (activeSessionIdRef.current === id) {
        startNewChat();
      }
    } catch (error) {
      // A refusal nearly always means a run is still going; the translated text says what to do.
      setChatHistoryDeleteError(isApiError(error) ? formatDeleteErrorMessage(error, t) : t('endo.chat.delete.failed'));
    }
  }, [chatHistoryDeleteTarget, deleteChatSessionMutation, startNewChat, t]);

  // #31 decision 27 — delete all of the user's chats; chats with a run still going stay.
  const handleConfirmDeleteAllChatHistory = useCallback(async () => {
    setChatHistoryDeleteError(null);
    try {
      const result = await deleteAllChatSessionsMutation.mutateAsync();
      setIsChatHistoryDeleteAllOpen(false);
      const activeId = activeSessionIdRef.current;
      if (activeId !== null && result.deletedCount > 0) {
        startNewChat();
      }
      showAppFeedbackToast(
        withCultureVars(
          t(result.skippedActiveCount > 0 ? 'endo.chat.deleteAll.kept' : 'endo.chat.deleteAll.done'),
          { count: result.deletedCount, kept: result.skippedActiveCount },
        ),
        { type: result.skippedActiveCount > 0 ? 'warning' : 'success' },
      );
    } catch (error) {
      setChatHistoryDeleteError(isApiError(error) ? formatDeleteErrorMessage(error, t) : t('endo.chat.deleteAll.failed'));
    }
  }, [deleteAllChatSessionsMutation, startNewChat, t]);

  const handleRequestHandoff = useCallback(() => {
    if (isProcessing || isLoadingSession || messages.length === 0) return;
    setIsHandoffConfirmOpen(true);
  }, [isLoadingSession, isProcessing, messages.length]);

  const handleConfirmHandoff = useCallback(async (mode: ChatHandoffMode) => {
    if (!messages.length) {
      setIsHandoffConfirmOpen(false);
      return;
    }

    const handoffOption = getChatHandoffModeOption(mode, t);

    setIsHandoffConfirmOpen(false);
    setInput('');
    setPendingAttachments([]);
    isProcessingRef.current = true;
    setIsProcessing(true);

    const transcript = buildConversationTranscript(messages);

    try {
      const res = await apiFetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            { role: 'system', content: handoffOption.systemPrompt },
            { role: 'user', content: `Summarize this conversation:\n\n${transcript}` },
          ],
          modelId: activeModelId || undefined,
          pageContext: chatPageContext,
          contextResources: requestContextResources,
          contextEntity: requestContextResources.includes('entity')
            ? launchEntityRef.current?.ref
            : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      let handoffContent = '';
      let connectionError: ClassifiedConnectionError | undefined;

      if (res.ok) {
        handoffContent = typeof data.text === 'string' ? data.text : '';
      } else if (res.status === 403) {
        handoffContent = 'Error: Admin access is required to use AI chat.';
      } else {
        connectionError = classifyConnectionError(`${res.status} ${data.error || res.statusText || ''}`);
      }

      const handoffMessages: ChatMessage[] = [{
        role: 'assistant',
        content: handoffContent
          ? `**${handoffOption.resultTitle}**\n\n${handoffContent}`
          : connectionError
            ? `**${handoffOption.resultTitle}**`
            : `**${handoffOption.resultTitle}**\n\nNo summary content was returned.`,
        connectionError,
      }];

      setMessages(handoffMessages);
      void persistChatSession(handoffMessages);
    } catch (error: any) {
      const connectionError = classifyConnectionError(error?.message ?? 'Request failed.');
      const handoffMessages: ChatMessage[] = [{
        role: 'assistant',
        content: `**${handoffOption.resultTitle}**`,
        connectionError,
      }];
      setMessages(handoffMessages);
      void persistChatSession(handoffMessages);
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  }, [activeModelId, messages, persistChatSession]);

  // The rows get one unchanging object; each call goes to the handlers of the latest render.
  const rowHandlersRef = useRef<EndoPanelRowActions | null>(null);
  useLayoutEffect(() => {
    rowHandlersRef.current = {
      onEdit: handleEditMessage,
      onConfirmAction: setChatEditConfirm,
      onVibeConfirm: (messageIndex) => {
        const message = messages[messageIndex];
        if (message?.vibeProposal) void handleVibeApply(message.vibeProposal, { messageIndex, engineeringRouting: message.engineeringRouting });
      },
      onVibeReject: (messageIndex, reasonTag) => {
        const proposal = messages[messageIndex]?.vibeProposal;
        if (proposal) handleVibeReject(proposal, reasonTag);
      },
      onRevertProposalZone: handleRevertProposalZone,
      onDesignerHandoff: handleDesignerHandoff,
      onApproveSemanticPlan: (bindingId, messageIndex) => { void handleSemanticPlanApproval(bindingId, messageIndex); },
      onRepairRevisionExecute: (messageIndex) => { void handleRepairRevisionExecute(messageIndex); },
      onContinueAgentTurn: handleContinueAgentTurn,
      onClarifyingReply: handleClarifyingReply,
      onOpenFormOffer: handleOpenFormOffer,
      onStartGrantedTask: handleStartGrantedTask,
    };
  });
  const rowActions = useMemo<EndoPanelRowActions>(() => ({
    onEdit: (...args) => rowHandlersRef.current?.onEdit(...args),
    onConfirmAction: (...args) => rowHandlersRef.current?.onConfirmAction(...args),
    onVibeConfirm: (...args) => rowHandlersRef.current?.onVibeConfirm(...args),
    onVibeReject: (...args) => rowHandlersRef.current?.onVibeReject(...args),
    onRevertProposalZone: (...args) => rowHandlersRef.current?.onRevertProposalZone(...args),
    onDesignerHandoff: (...args) => rowHandlersRef.current?.onDesignerHandoff(...args),
    onApproveSemanticPlan: (...args) => rowHandlersRef.current?.onApproveSemanticPlan(...args),
    onRepairRevisionExecute: (...args) => rowHandlersRef.current?.onRepairRevisionExecute(...args),
    onContinueAgentTurn: () => rowHandlersRef.current?.onContinueAgentTurn(),
    onClarifyingReply: (...args) => rowHandlersRef.current?.onClarifyingReply(...args),
    onOpenFormOffer: (...args) => rowHandlersRef.current?.onOpenFormOffer(...args),
    onStartGrantedTask: async (...args) => { await rowHandlersRef.current?.onStartGrantedTask(...args); },
  }), []);

  return (
    <EndoDisplayNameContext.Provider value={endoDisplayName}>
    <AnimatePresence>
      {isOpen && (
        <>
        <motion.aside
          initial={
            isOverlayShell
              ? { opacity: 0, x: isRtl ? -32 : 32, y: -14, scale: 0.98 }
              : isDockedLayout && effectiveDockSide === 'left'
                ? { opacity: 0, x: isRtl ? 48 : -48 }
                : isDockedLayout && effectiveDockSide === 'right'
                  ? { opacity: 0, x: isRtl ? -48 : 48 }
                  : { opacity: 0, scale: 0.95 }
          }
          animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
          exit={
            isOverlayShell
              ? { opacity: 0, x: isRtl ? -24 : 24, y: -10, scale: 0.98 }
              : isDockedLayout && effectiveDockSide === 'left'
                ? { opacity: 0, x: isRtl ? 40 : -40 }
                : isDockedLayout && effectiveDockSide === 'right'
                  ? { opacity: 0, x: isRtl ? -40 : 40 }
                  : { opacity: 0, scale: 0.95 }
          }
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className={cn(
            'fixed z-[100] flex flex-col shrink-0 overflow-hidden shadow-2xl',
            AI_PANEL_SURFACE_CLASS,
            isOverlayShell && 'inset-0 rounded-none border-0',
            isDockedLayout && effectiveDockSide === 'left' && 'start-0 top-0 bottom-0 rounded-none border-e border-primary-500/30',
            isDockedLayout && effectiveDockSide === 'right' && 'end-0 top-0 bottom-0 rounded-none border-s border-primary-500/30',
            !isOverlayShell && !isDockedLayout && !isSideDocked && 'rounded-2xl border-[3px] border-primary-500/45',
          )}
          style={
            isOverlayShell
              ? { width: '100%', height: '100dvh' }
              : isDockedLayout && effectiveDockSide === 'left'
                ? {
                    insetInlineStart: 0,
                    top: 0,
                    width: `${effectiveDockWidth}px`,
                    height: '100dvh',
                    cursor: isDockResizing ? 'col-resize' : 'default',
                  }
                : isDockedLayout && effectiveDockSide === 'right'
                  ? {
                      insetInlineEnd: 0,
                      top: 0,
                      width: `${effectiveDockWidth}px`,
                      height: '100dvh',
                      cursor: isDockResizing ? 'col-resize' : 'default',
                    }
                  : {
                      right: `${panelPos.x}px`,
                      top: `${panelPos.y}px`,
                      width: `${panelSize.width}px`,
                      height: `${panelSize.height}px`,
                      cursor: isPanelMaximized
                        ? 'default'
                        : isDragging
                          ? 'grabbing'
                          : isResizing
                            ? 'se-resize'
                            : 'grab',
                    }
          }
          onMouseDown={handleMouseDown}
        >
          {isDockedLayout ? (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={t('endo.panel.resizeAria')}
              data-panel-dock-resize
              className={cn(
                AI_PANEL_DOCK_SPLITTER_CLASS,
                effectiveDockSide === 'left' ? 'end-0' : 'start-0',
                isDockResizing && 'bg-primary-500/40',
              )}
              onMouseDown={handleDockResizeMouseDown}
            />
          ) : null}
          <div
            className={cn(
              'flex shrink-0 select-none items-center border-b border-border-subtle px-2',
              AI_PANEL_HEADER_ROW1_SURFACE_CLASS,
              isDockedLayout ? AI_PANEL_MAIN_HEADER_HEIGHT_DOCKED_CLASS : AI_PANEL_MAIN_HEADER_HEIGHT_CLASS,
              !isOverlayShell && !isPanelMaximized && !isSideDocked && 'cursor-grab active:cursor-grabbing',
            )}
          >
            {!isOverlayShell && !isSideDocked ? (
              <GripHorizontal className="pointer-events-none me-1 h-3 w-3 text-slate-300" />
            ) : null}
            {endoIconUrl ? (
              <img src={endoIconUrl} alt="" aria-hidden className="pointer-events-none me-1.5 h-3 w-3 rounded-sm object-contain" />
            ) : (
              <Bot className="pointer-events-none me-1.5 h-3 w-3 text-primary-500" />
            )}
            <span className="pointer-events-none truncate text-[11px] font-semibold tracking-tight text-slate-800">{endoDisplayName}</span>

            {isProcessing && !messages[messages.length - 1]?.agentThinking ? (
              <div className="ms-auto flex items-center gap-1 text-[10px] font-medium text-amber-600 pointer-events-none">
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden />
                <ThinkingAnimatedLabel />
              </div>
            ) : null}

            <div className={cn('flex items-center gap-0.5', !(isProcessing && !messages[messages.length - 1]?.agentThinking) && 'ms-auto')} data-panel-maximize>
              {!isOverlayShell ? (
                <>
                  <div className="flex items-center gap-1" data-panel-dock>
                    <AppButton
                      type="button"
                      className={getAiPanelDockButtonClassName(panelDockSide === 'left')}
                      aria-label={panelDockSide === 'left' ? t('endo.panel.undockLeft') : t('endo.panel.dockLeft')}
                      aria-pressed={panelDockSide === 'left'}
                      title={panelDockSide === 'left' ? t('endo.panel.undock') : t('endo.panel.dockLeft')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => togglePanelDock('left')}
                    >
                      <PanelLeft className="h-3 w-3" />
                    </AppButton>
                    <AppButton
                      type="button"
                      className={getAiPanelDockButtonClassName(panelDockSide === 'right')}
                      aria-label={panelDockSide === 'right' ? t('endo.panel.undockRight') : t('endo.panel.dockRight')}
                      aria-pressed={panelDockSide === 'right'}
                      title={panelDockSide === 'right' ? t('endo.panel.undock') : t('endo.panel.dockRight')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => togglePanelDock('right')}
                    >
                      <PanelRight className="h-3 w-3" />
                    </AppButton>
                  </div>
                  <span className={AI_PANEL_HEADER_ACTION_SEPARATOR_CLASS} aria-hidden="true" />
                  {!isSideDocked ? (
                    <AppButton
                      type="button"
                      size="icon-sm"
                      className={cn(ICON_ACTION_BUTTON_BASE_CLASS, AI_PANEL_HEADER_ICON_BUTTON_CLASS, ICON_ACTION_CANCEL_CLASS)}
                      aria-label={isPanelMaximized ? t('endo.panel.restoreWindow') : t('endo.panel.maximizeWindow')}
                      title={isPanelMaximized ? t('endo.panel.restore') : t('endo.panel.maximize')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={togglePanelMaximize}
                    >
                      {isPanelMaximized ? (
                        <Minimize2 className="h-3 w-3" />
                      ) : (
                        <Maximize2 className="h-3 w-3" />
                      )}
                    </AppButton>
                  ) : null}
                </>
              ) : null}

              <AppButton
                closeIcon
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onClose}
                aria-label={t('endo.panel.closeChat')}
              >
                <X className="h-3 w-3" />
              </AppButton>
            </div>
          </div>

          <div className={cn('min-w-0 overflow-x-hidden border-b pointer-events-auto select-text', AI_PANEL_BORDER_CLASS)}>
            <div
              ref={modelMenuRef}
              className={cn(
                'relative flex min-h-5 items-center gap-1 py-0.5',
                AI_PANEL_HEADER_ROW2_SURFACE_CLASS,
                AI_PANEL_SUBBAR_INSET_CLASS,
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1">
                  <p className="truncate text-[11px] font-semibold leading-3 text-slate-800">
                    {availableModelsQuery.isLoading
                      ? t('endo.panel.loadingModels')
                      : selectedModel?.name ?? t('endo.panel.noModels')}
                  </p>
                  {selectedModel ? renderCapabilities(selectedModel.capabilities, t, 'xs') : null}
                </div>
              </div>

              <AppButton
                closeIcon
                aria-label={t('endo.panel.changeModel')}
                aria-haspopup="listbox"
                aria-expanded={isModelMenuOpen}
                disabled={availableModelsQuery.isLoading || availableModels.length === 0}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setIsModelMenuOpen((open) => !open)}
                className={cn(AI_PANEL_HEADER_ICON_BUTTON_CLASS, 'shrink-0')}
              >
                <ChevronDown className={cn('h-2.5 w-2.5 transition-transform', isModelMenuOpen && 'rotate-180')} />
              </AppButton>

              {isModelMenuOpen && groupedModels.length > 0 ? (
                <div
                  className={cn(SPLIT_BUTTON_DROP_UP_MENU_FIXED_CLASS, 'min-w-[16rem] py-1')}
                  style={modelMenuStyle}
                  role="listbox"
                  aria-label={t('endo.panel.availableModels')}
                >
                  {groupedModels.map((group) => (
                    <div key={group.providerLabel}>
                      <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        {group.providerLabel}
                      </div>
                      {group.models.map((model) => {
                        const isSelected = model.id === activeModelId;
                        return (
                          <button
                            key={model.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className={cn(
                              SPLIT_BUTTON_MENU_ITEM_CLASS,
                              'items-center gap-2 py-2 pl-5 pr-3',
                              isSelected && 'bg-indigo-50 text-indigo-700',
                            )}
                            onClick={() => {
                              setSelectedModelId(model.id);
                              setIsModelMenuOpen(false);
                            }}
                          >
                            <span className="min-w-0 flex-1 truncate font-medium">{model.name}</span>
                            {renderCapabilities(model.capabilities, t, 'xs')}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div
              data-chat-title
              className={cn(
                'relative flex flex-col gap-0.5 border-t border-slate-200',
                AI_PANEL_HEADER_ROW3_SURFACE_CLASS,
              )}
            >
              <div className={cn('flex items-center gap-0.5 pt-0.5', AI_PANEL_SUBBAR_INSET_CLASS)}>
              <div className="min-w-0 flex-1">
                {isEditingTitle ? (
                  <div
                    className="flex min-w-0 items-center gap-1"
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    <UiInput
                      size="sm"
                      aiAssist={false}
                      autoFocus
                      value={titleDraft}
                      onChange={(event) => setTitleDraft(event.target.value)}
                      onFocus={(event) => event.currentTarget.select()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void confirmTitleEdit();
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          cancelTitleEdit();
                        }
                      }}
                      className="h-5 min-w-0 flex-1 !h-5 !min-h-5 rounded border border-slate-200 bg-white px-1.5 text-[11px] text-slate-800 outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-100"
                      ariaLabel={t('endo.panel.chatTitle')}
                    />
                    <AppButton
                      type="button"
                      size="icon-sm"
                      className={cn(AI_PANEL_HEADER_ICON_BUTTON_CLASS, ICON_ACTION_CONFIRM_CLASS)}
                      aria-label={t('endo.panel.confirmTitle')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => { void confirmTitleEdit(); }}
                    >
                      <Check className="h-3 w-3" />
                    </AppButton>
                    <AppButton
                      type="button"
                      size="icon-sm"
                      className={cn(AI_PANEL_HEADER_ICON_BUTTON_CLASS, ICON_ACTION_CANCEL_CLASS)}
                      aria-label={t('endo.panel.cancelTitleEdit')}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={cancelTitleEdit}
                    >
                      <X className="h-3 w-3" />
                    </AppButton>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="block h-5 w-full truncate rounded px-0.5 text-left text-[11px] font-medium leading-tight text-slate-700 hover:bg-slate-50"
                    title={withCultureVars(t('endo.panel.chatTitleRenameHint'), { title: chatTitle })}
                    onDoubleClick={startTitleEdit}
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    {chatTitle}
                  </button>
                )}
              </div>

              <AppButton
                closeIcon
                aria-label={t('endo.panel.newChat')}
                title={t('endo.panel.newChat')}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={startNewChat}
                className={cn(AI_PANEL_HEADER_ICON_BUTTON_CLASS, 'shrink-0')}
              >
                <MessageSquarePlus className="h-3 w-3" />
              </AppButton>

              <AppButton
                closeIcon
                aria-label={t('endo.panel.chatHistory')}
                aria-pressed={isHistoryPanelOpen}
                title={t('endo.panel.chatHistory')}
                disabled={chatSessionsQuery.isLoading || isLoadingSession}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => setIsHistoryPanelOpen((open) => !open)}
                className={cn(
                  AI_PANEL_HEADER_ICON_BUTTON_CLASS,
                  'shrink-0',
                  isHistoryPanelOpen && 'bg-sky-50 text-sky-500 hover:bg-sky-50 hover:text-sky-600',
                )}
              >
                {isLoadingSession ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <History className="h-3 w-3" />
                )}
              </AppButton>

              <AppButton
                closeIcon
                aria-label={t('endo.myMemory.open')}
                aria-pressed={isMyMemoryOpen}
                title={t('endo.myMemory.open')}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => setIsMyMemoryOpen(true)}
                className={cn(AI_PANEL_HEADER_ICON_BUTTON_CLASS, 'shrink-0')}
              >
                <Brain className="h-3 w-3" />
              </AppButton>

              <AppButton
                closeIcon
                aria-label={t('endo.grants.title')}
                aria-pressed={isMyGrantsOpen}
                title={t('endo.grants.title')}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => setIsMyGrantsOpen(true)}
                className={cn(AI_PANEL_HEADER_ICON_BUTTON_CLASS, 'shrink-0')}
              >
                <KeyRound className="h-3 w-3" />
              </AppButton>

              <AppButton
                closeIcon
                aria-label={t('endo.documents.title')}
                aria-pressed={isMyDocumentsOpen}
                title={t('endo.documents.title')}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => setIsMyDocumentsOpen(true)}
                className={cn(AI_PANEL_HEADER_ICON_BUTTON_CLASS, 'shrink-0')}
              >
                <FileText className="h-3 w-3" />
              </AppButton>
              </div>
            </div>
          </div>

          {isHistoryPanelOpen ? (
              <ChatHistoryPanel
                items={chatHistoryItems}
                activeSessionId={activeSessionId}
                filterQuery={historyFilterQuery}
                onFilterQueryChange={setHistoryFilterQuery}
                isLoading={chatSessionsQuery.isLoading}
                isLoadingSession={isLoadingSession}
                deletePendingId={
                  deleteChatSessionMutation.isPending && typeof deleteChatSessionMutation.variables === 'number'
                    ? deleteChatSessionMutation.variables
                    : null
                }
                onSelectSession={(sessionId) => { void loadChatSession(sessionId); }}
                onRequestDelete={handleRequestDeleteChatHistory}
                onExport={downloadAiChatExport}
                onRequestDeleteAll={() => {
                  setChatHistoryDeleteError(null);
                  setIsChatHistoryDeleteAllOpen(true);
                }}
                isDeletingAll={deleteAllChatSessionsMutation.isPending}
                onClose={() => setIsHistoryPanelOpen(false)}
              />
            ) : (
          <UiContextChatPanel
            placement="fill"
            placeholder={formatLocalizedQueuedPlaceholder(queuedSubmitCount, t)}
            promptAriaLabel={t('endo.prompt.ariaLabel')}
            sendTitle={queuedSubmitCount > 0 && isProcessing ? t('endo.prompt.queueMessage') : t('endo.prompt.sendMessage')}
            sendAriaLabel={queuedSubmitCount > 0 && isProcessing ? t('endo.prompt.queueMessage') : t('endo.prompt.sendMessage')}
            models={availableModels.map((model) => ({ id: model.id, name: model.name }))}
            modelId={activeModelId}
            onModelChange={setSelectedModelId}
            modelsLoading={availableModelsQuery.isLoading}
            aiEnabled={availableModelsQuery.data?.enabled ?? availableModels.length > 0}
            disabledBanner=""
            emptyModelsBanner=""
            sending={isProcessing}
            showModelPicker={false}
            showSendingIndicator={false}
            promptValue={input}
            onPromptChange={setInput}
            promptAutoGrow
            promptDisabled={availableModels.length === 0}
            sendDisabled={!canSend}
            promptClassName={cn(AI_PANEL_PROMPT_BOX_CLASS, AI_PANEL_PROMPT_SURFACE_CLASS)}
            promptSurfaceClassName={AI_PANEL_PROMPT_INPUT_SURFACE_CLASS}
            promptFieldClassName="-mx-[7px]"
            footerClassName={cn('min-w-0 overflow-x-hidden pointer-events-auto', AI_PANEL_BORDER_CLASS, AI_PANEL_FOOTER_SURFACE_CLASS)}
            onPromptPaste={handlePromptPaste}
            onPromptPointerDown={(event) => event.stopPropagation()}
            onSubmitPrompt={() => { void handleSubmit(); }}
            onStop={isProcessing ? handleStopTurn : undefined}
            stopTitle={t('endo.panel.stopRun')}
            bodySlot={messages.length === 0 ? (
              <div className={cn('relative flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4 pointer-events-auto select-text', AI_PANEL_BODY_SURFACE_CLASS)}>
                <div className={cn('absolute inset-0 flex flex-col items-center justify-center text-center p-6', AI_PANEL_BODY_SURFACE_CLASS)}>
                  <div className={cn('w-12 h-12 rounded-2xl border shadow-sm flex items-center justify-center mb-4', AI_PANEL_BORDER_CLASS, AI_PANEL_CARD_SURFACE_CLASS)}>
                    {endoIconUrl ? (
                      <img src={endoIconUrl} alt="" aria-hidden className="w-6 h-6 rounded object-contain" />
                    ) : (
                      <Bot className="w-6 h-6 text-primary-500" />
                    )}
                  </div>
                  <h3 className="text-sm font-medium text-slate-800 tracking-tight">{endoDisplayName}</h3>
                  <p className="text-xs text-slate-500 mt-2">
                    {t('endo.panel.emptyTagline')}
                  </p>
                </div>
              </div>
            ) : (
              <AiPanelMessageList
                messageCount={messages.length}
                className={cn('flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4 relative pointer-events-auto select-text', AI_PANEL_BODY_SURFACE_CLASS)}
                renderMessage={(idx) => {
                  const msg = messages[idx];
                  const tokenUsage = msg.role === 'assistant' && !(idx === messages.length - 1 && isProcessing)
                    ? (msg.tokenUsage ?? estimateAssistantTurnTokenUsage(messages, idx))
                    : null;
                  return (
                    <EndoPanelMessageRow
                      key={`msg-${idx}-${msg.role}-${msg.attachments?.map((attachment) => attachment.fileId).join(',') ?? ''}`}
                      message={msg}
                      messageIndex={idx}
                      isLastMessage={idx === messages.length - 1}
                      isProcessing={isProcessing}
                      galleryImages={chatImageGallery}
                      inputTokens={tokenUsage?.inputTokens}
                      outputTokens={tokenUsage?.outputTokens}
                      userAvatar={userAvatar}
                      canHandOffToDesigner={clientComponentsOpen}
                      actions={rowActions}
                      vibeApplyBusy={vibeApplyBusy}
                      vibeApplyingProposalId={vibeApplyingProposalId}
                      planApprovalBusy={planApprovalBusy}
                      repairExecuteBusy={repairExecuteBusy}
                      verifiedQueryQuestion={
                        mayVerifyQueries && msg.role === 'assistant' && messages[idx - 1]?.role === 'user'
                          ? sanitizeUserMessageForUi({ role: 'user', content: messages[idx - 1]!.content }).content
                          : undefined
                      }
                      verifiedQueryCulture={culture?.cultureId}
                    />
                  );
                }}
              >
                {isProcessing && !(
                  messages[messages.length - 1]?.role === 'assistant'
                  && (
                    messages[messages.length - 1]?.agentThinking
                    || (messages[messages.length - 1]?.toolSteps?.length ?? 0) > 0
                    || messages[messages.length - 1]?.vibePlan
                  )
                ) ? (
                  <div className="flex items-start gap-3 text-xs">
                    <div className={cn('flex h-8 w-8 items-center justify-center shrink-0 rounded-full shadow-sm shadow-slate-300/30', AI_PANEL_ASSISTANT_AVATAR_CLASS)}>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    </div>
                  </div>
                ) : null}
                <div ref={messagesEndRef} />
              </AiPanelMessageList>
            )}
            footerAbove={mayUseCodingTools && chatMode === 'agent' && appliedChangeBatch && appliedChangeBatch.items.length > 0 ? (
              <VibeAppliedChangesFooter
                items={appliedChangeBatch.items}
                onReject={(changeSetId, reasonTag) => { void handleRejectChange(changeSetId, reasonTag); }}
                onRevertZone={(changeSetId, zone) => { void handleRevertAppliedZone(changeSetId, zone); }}
                busy={vibeApplyBusy}
                rejectingChangeSetId={rejectingChangeSetId}
                rejectingZoneKey={rejectingZoneKey}
              />
            ) : null}
            promptAbove={(
              <>
                {supportsFileInput ? (
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={CHAT_FILE_ACCEPT}
                    className="hidden"
                    onChange={(event) => {
                      void handleFileChange(event);
                    }}
                  />
                ) : null}
                <div className={cn(
                  'flex flex-col gap-1 px-4',
                  (agentMcpWarnings.length > 0 || pendingAttachments.length > 0) && 'pt-3',
                )}>
                  {agentMcpWarnings.length > 0 ? (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold">{t('endo.mcp.warningsTitle')}</div>
                        <ul className="mt-1 list-disc ps-4">
                          {agentMcpWarnings.map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : null}
                  {pendingAttachments.some((attachment) => attachment.kind === 'image') ? (
                    <div className="flex flex-wrap gap-3 px-1 pt-1">
                      {pendingAttachments
                        .filter((attachment) => attachment.kind === 'image')
                        .map((attachment) => (
                          <PendingImageAttachmentChip
                            key={attachment.fileId}
                            attachment={attachment}
                            compact={true}
                            onRemove={() => removePendingAttachment(attachment.fileId)}
                          />
                        ))}
                    </div>
                  ) : null}
                  {pendingAttachments.some((attachment) => attachment.kind !== 'image') ? (
                    <div className="flex flex-wrap gap-2 px-1">
                      {pendingAttachments
                        .filter((attachment) => attachment.kind !== 'image')
                        .map((attachment) => (
                          <PendingFileAttachmentChip
                            key={attachment.fileId}
                            attachment={attachment}
                            onRemove={() => removePendingAttachment(attachment.fileId)}
                          />
                        ))}
                    </div>
                  ) : null}
                </div>
              </>
            )}
            promptComposerStart={(
              <ChatContextResourceRow
                pageContext={pageContext}
                resourceEnv={chatContextResourceEnv}
                attachedIds={attachedContextResourceIds}
                entityLabel={launchEntity?.title}
                onAdd={addContextResource}
                onRemove={removeContextResource}
              />
            )}
            promptToolbarStart={(
              <>
                <ChatModeDropdown
                  mode={chatMode}
                  onChange={handleChatModeChange}
                  allowedIds={mayUseCodingTools ? undefined : USER_CHAT_MODE_IDS}
                  compact
                />
                {chatMode === 'agent' && supportsAgentMode ? (
                  <>
                    <AiPanelPromptToolbarSeparator />
                    <AgentCapabilityDropdown
                      scope={agentCapabilityScope}
                      onChange={handleAgentCapabilityScopeChange}
                      allowedPacks={allowedCapabilityPacks}
                      enabledMcpServers={enabledMcpServers}
                      disabled={availableModels.length === 0}
                      compact
                    />
                    {mayUseCodingTools ? (
                      <>
                        <AiPanelPromptToolbarSeparator />
                        <AgentPlanActToggle
                          mode={agentPlanActMode}
                          onChange={setAgentPlanActMode}
                          disabled={availableModels.length === 0}
                        />
                      </>
                    ) : null}
                    {autonomyAccess && autonomyTier && autonomyAccess.allowedTiers.length > 1 ? (
                      <>
                        <AiPanelPromptToolbarSeparator />
                        <AgentAutonomyDropdown
                          tier={autonomyTier}
                          allowedTiers={autonomyAccess.allowedTiers}
                          evalCeiling={autonomyEvalCeiling}
                          onChange={setChosenAutonomyTier}
                          disabled={availableModels.length === 0}
                        />
                      </>
                    ) : null}
                  </>
                ) : null}
              </>
            )}
            promptToolbarEnd={(
              <>
                {chatMode !== 'plan' ? (
                  <>
                    <ChatTokenIndicator
                      usedTokens={currentTokenUsage}
                      limitTokens={contextWindowTokens}
                      onHandoffClick={handleRequestHandoff}
                      disabled={isLoadingSession || messages.length === 0}
                    />
                    <AiPanelPromptToolbarSeparator />
                  </>
                ) : null}
                {supportsFileInput ? (
                  <>
                    <AppButton
                      type="button"
                      size="icon-sm"
                      className={cn(ICON_ACTION_BUTTON_BASE_CLASS, 'h-5 w-5 min-h-0 min-w-0 rounded', ICON_ACTION_CANCEL_CLASS)}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => fileInputRef.current?.click()}
                      disabled={availableModels.length === 0}
                      aria-label={t('endo.prompt.addFile')}
                    >
                      <Plus className="h-3 w-3" />
                    </AppButton>
                    <AiPanelPromptToolbarSeparator />
                  </>
                ) : null}
                {chatMode === 'agent' && supportsAgentMode ? (
                  <>
                    <AppButton
                      type="button"
                      size="icon-sm"
                      className={cn(ICON_ACTION_BUTTON_BASE_CLASS, 'h-5 w-5 min-h-0 min-w-0 rounded', ICON_ACTION_CANCEL_CLASS)}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => { void handleRunInBackground(); }}
                      disabled={!canSend || backgroundTaskSubmitting}
                      aria-label={t('endo.backgroundTask.trigger')}
                      title={t('endo.backgroundTask.trigger')}
                    >
                      {backgroundTaskSubmitting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Clock className="h-3 w-3" />
                      )}
                    </AppButton>
                    <AiPanelPromptToolbarSeparator />
                  </>
                ) : null}
              </>
            )}
            promptBelow={(chatMode === 'agent' || chatMode === 'plan') && !supportsAgentMode ? (
              <p className="ps-[4px] text-[11px] text-amber-700">
                {withCultureVars(t('endo.mode.selectToolsModel'), {
                  mode: chatMode === 'plan' ? t('endo.mode.plan') : t('endo.mode.agent'),
                })}
              </p>
            ) : null}
            sendButtonClassName={cn(
              ICON_ACTION_BUTTON_BASE_CLASS,
              'h-5 w-5 min-h-0 min-w-0 shrink-0 rounded bg-indigo-600 text-white hover:bg-indigo-700',
              'disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400',
            )}
          />
            )}

          {!isPanelMaximized && !isOverlayShell && !isSideDocked ? (
          <div
            data-panel-resize
            className="absolute bottom-0 right-0 z-10 h-4 w-4 cursor-se-resize"
            onMouseDown={handleResizeMouseDown}
            aria-hidden
          >
            <svg viewBox="0 0 16 16" className="h-full w-full text-slate-300" fill="currentColor">
              <path d="M14 14h-2v-2h2v2zm-4 0h-2v-2h2v2zm-4 0H4v-2h2v2zm8-4h-2V8h2v2zm-4 0h-2V8h2v2zm-4 0H4V8h2v2z" />
            </svg>
          </div>
          ) : null}
        </motion.aside>

          <ChatEditConfirmModal
            action={chatEditConfirm}
            messageCount={messages.length}
            onCancel={() => setChatEditConfirm(null)}
            onConfirm={handleConfirmChatEdit}
          />
          <ChatHandoffConfirmModal
            isOpen={isHandoffConfirmOpen}
            messageCount={messages.length}
            onCancel={() => setIsHandoffConfirmOpen(false)}
            onConfirm={(mode) => { void handleConfirmHandoff(mode); }}
          />
          <ChatHistoryDeleteConfirmModal
            session={chatHistoryDeleteTarget}
            isDeleting={deleteChatSessionMutation.isPending}
            error={chatHistoryDeleteError}
            onCancel={() => setChatHistoryDeleteTarget(null)}
            onConfirm={() => { void handleConfirmDeleteChatHistory(); }}
          />
          <ChatHistoryDeleteAllConfirmModal
            open={isChatHistoryDeleteAllOpen}
            isDeleting={deleteAllChatSessionsMutation.isPending}
            error={chatHistoryDeleteError}
            onCancel={() => setIsChatHistoryDeleteAllOpen(false)}
            onConfirm={() => { void handleConfirmDeleteAllChatHistory(); }}
          />
          <MyAssistantMemoryDialog open={isMyMemoryOpen} onClose={() => setIsMyMemoryOpen(false)} />
          <MyGrantsDialog open={isMyGrantsOpen} onClose={() => setIsMyGrantsOpen(false)} />
          <MyDocumentsDialog open={isMyDocumentsOpen} isAdmin={isAdmin} onClose={() => setIsMyDocumentsOpen(false)} />
        </>
      )}
    </AnimatePresence>
    </EndoDisplayNameContext.Provider>
  );
};

/** @deprecated Use EndoPanel */
export { EndoPanel as AiPanel };
