import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Blocks, Bot, Braces, Loader2, Lock, Play, Rocket, Save, Trash2, X } from 'lucide-react';
import { workflowsApi, WorkflowsApiError } from '../api/workflowsApi';
import { fetchDataSourcesList } from '../../../shared/api/queries/data-sources';
import { fetchPublishedEdgeApiOptions } from '../../../shared/api/queries/data-api';
import type { DesignerViewport, DesignerViewState, WorkflowDataSourceOption, WorkflowDesignerProjection, WorkflowEdgeApiOption, WorkflowModel, WorkflowNode, WorkflowSecretReference } from '../types';
import { AppButton, CanvasToolbar, ConfirmDialogShell, WorkspaceBackIcon } from '../../../shared/ui';
import { TEXT_DEFAULT_CLASS } from '../../../shared/ui/neutralTones';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { GraphCanvas } from './GraphCanvas';
import { buildEdgeStatusByKey, type ExecutionVisualState } from '../lib/executionVisualization';
import type { DataFlowState } from '../lib/executionDataFlow';
import {
  computeWorkflowGraphLayout,
  type WorkflowGraphLayoutMode,
} from '../lib/computeWorkflowGraphLayout';
import { WorkflowPalette } from './WorkflowPalette';
import { NodePropertiesFloatingPanel } from './NodePropertiesFloatingPanel';
import { WorkflowSecretReferencesPanel } from './WorkflowSecretReferencesPanel';
import { EdgeSelectorPopover } from './EdgeSelectorPopover';
import { WorkflowExecutePanel } from './WorkflowExecutePanel';
import { WorkflowExecuteFixtureDialog } from './WorkflowExecuteFixtureDialog';
import { buildDefaultWorkflowFixtureSetJson } from '../lib/buildDefaultWorkflowFixtureSet';
import { WorkflowPublishedSwitch } from './WorkflowPublishedSwitch';
import { WorkflowStartSettingsPanel } from './WorkflowStartSettingsPanel';
import { WorkflowWorkspaceMetadataFooter } from './WorkflowWorkspaceMetadataFooter';
import { WorkflowDossierButton } from './WorkflowDossierButton';
import { WorkflowDesignerAiPanel } from './WorkflowDesignerAiPanel';
import { buildDefaultNode, generateNodeKey } from './nodeTemplates';
import type { WorkflowNodeDragPayload } from './workflowDragPayload';
import { applyWorkflowDraftOperationsLocal } from '../lib/workflowDraftLocalApply';
import { buildRenameNodeOperations } from '../lib/buildRenameNodeOperations';
import { parseDesignerView, serializeDesignerView, isDesignerViewDirty } from '../lib/designerViewState';
import { resolveWorkflowNodePositions } from '../lib/resolveWorkflowNodePositions';
import { decideOutsideDraftChange } from '../lib/outsideDraftChange';
import { useCultureT } from '../../../core/culture/CultureContext';
import { isWorkflowPublished } from '../lib/workflowPublished';
import { allowedSelectorTypesForSource, type EdgeSelectorType } from './edgeSelectorRules';
import { useWorkflowEditorOverlayDeepLink } from '../hooks/useWorkflowEditorOverlayDeepLink';

type PendingConnection = { anchor: { x: number; y: number }; fromNodeKey: string; toNodeKey: string };
type PendingReconnect = PendingConnection & { edgeKey: string };

/** Least time between two checks for a draft changed outside the Designer (focus / pointer re-entry). */
const OUTSIDE_CHANGE_CHECK_INTERVAL_MS = 3000;

/**
 * Workflow authoring workspace. Semantic edits and designer layout stay local until the author
 * explicitly saves the draft with the header Save action.
 */
export const WorkflowEditorWorkspace: React.FC<{
  definitionId: number;
  onBack: () => void;
  onPublicationChanged?: () => void;
  dossierDefinitionId: number | null;
  onOpenDossier: (definitionId: number) => void;
  onCloseDossier: () => void;
}> = ({
  definitionId,
  onBack,
  onPublicationChanged,
  dossierDefinitionId,
  onOpenDossier,
}) => {
  const t = useCultureT();
  const [projection, setProjection] = useState<WorkflowDesignerProjection | null>(null);
  const [localModel, setLocalModel] = useState<WorkflowModel | null>(null);
  const [view, setView] = useState<DesignerViewState>({ nodePositions: {} });
  const [initialViewport, setInitialViewport] = useState<DesignerViewport | undefined>(undefined);
  const [savedViewJson, setSavedViewJson] = useState('{"nodePositions":{}}');
  const [pendingOperations, setPendingOperations] = useState<unknown[]>([]);
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [executeOpen, setExecuteOpen] = useState(false);
  const [outputSchemaOpen, setOutputSchemaOpen] = useState(false);
  const [fixturesJson, setFixturesJson] = useState('{"fixtures":{}}');
  const [secretReferencesOpen, setSecretReferencesOpen] = useState(false);
  const [startSettingsOpen, setStartSettingsOpen] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [secretReferences, setSecretReferences] = useState<WorkflowSecretReference[]>([]);
  const [dataSources, setDataSources] = useState<WorkflowDataSourceOption[]>([]);
  const [edgeApis, setEdgeApis] = useState<WorkflowEdgeApiOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingConnection, setPendingConnection] = useState<PendingConnection | null>(null);
  const [pendingReconnect, setPendingReconnect] = useState<PendingReconnect | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [executionVisualState, setExecutionVisualState] = useState<ExecutionVisualState | null>(null);
  const [dataFlowState, setDataFlowState] = useState<DataFlowState | null>(null);
  const [fitViewRequestId, setFitViewRequestId] = useState(0);
  const [activeLayoutMode, setActiveLayoutMode] = useState<WorkflowGraphLayoutMode | null>(null);

  const applyProjection = useCallback((p: WorkflowDesignerProjection) => {
    const savedView = parseDesignerView(p.designerView?.viewJson);
    // Nodes added outside the Designer (the assistant, an import) have no saved position: place them
    // next to their placed neighbours, keep hand-placed ones, drop positions of removed nodes. The
    // result counts as the saved state, so opening the Designer does not mark the draft dirty.
    const nextView: DesignerViewState = {
      ...savedView,
      nodePositions: resolveWorkflowNodePositions(p.model, savedView.nodePositions),
    };
    const canonicalViewJson = serializeDesignerView(nextView);
    setProjection(p);
    setLocalModel(p.model);
    setView(nextView);
    setInitialViewport(nextView.viewport);
    setSavedViewJson(canonicalViewJson);
    setPendingOperations([]);
    setActiveLayoutMode(null);
  }, []);

  const load = useCallback(async () => {
    const result = await workflowsApi.getProjection(definitionId);
    applyProjection(result.projection as WorkflowDesignerProjection);
  }, [applyProjection, definitionId]);

  const loadSecretReferences = useCallback(async () => {
    const result = await workflowsApi.listSecretReferences();
    setSecretReferences(result.references);
  }, []);

  const loadDataSources = useCallback(async () => {
    const result = await fetchDataSourcesList();
    setDataSources(result.items.map((item) => ({ id: item.id, name: item.name, type: item.type })));
  }, []);

  const loadEdgeApis = useCallback(async () => {
    setEdgeApis(await fetchPublishedEdgeApiOptions());
  }, []);

  useEffect(() => {
    void load();
    void loadSecretReferences();
    void loadDataSources();
    void loadEdgeApis();
  }, [load, loadSecretReferences, loadDataSources, loadEdgeApis]);

  const viewDirty = useMemo(() => isDesignerViewDirty(view, savedViewJson), [savedViewJson, view]);
  const isDirty = pendingOperations.length > 0 || viewDirty;
  const readOnly = useMemo(() => (projection ? isWorkflowPublished(projection) : false), [projection]);

  const loadedDraftVersion = projection?.draftVersion ?? null;
  const outsideCheckRef = useRef({ isDirty, busy, lastCheckAt: 0 });
  outsideCheckRef.current.isDirty = isDirty;
  outsideCheckRef.current.busy = busy;

  /** Picks up a draft changed outside the Designer (e.g. by the assistant in chat). Without local
   * edits the canvas reloads; with local edits it only warns, since Save would hit the version check. */
  const checkForOutsideChange = useCallback(async () => {
    const state = outsideCheckRef.current;
    if (loadedDraftVersion == null || state.busy || document.visibilityState === 'hidden') return;
    const now = Date.now();
    if (now - state.lastCheckAt < OUTSIDE_CHANGE_CHECK_INTERVAL_MS) return;
    state.lastCheckAt = now;
    try {
      const result = await workflowsApi.getProjection(definitionId);
      const latest = result.projection as WorkflowDesignerProjection;
      if (outsideCheckRef.current.busy) return;
      const action = decideOutsideDraftChange({
        loadedDraftVersion,
        latestDraftVersion: latest.draftVersion,
        hasLocalChanges: outsideCheckRef.current.isDirty,
      });
      if (action === 'none') return;
      if (action === 'warn') {
        setNotice(t('workflows.designer.changedOutside'));
        return;
      }
      applyProjection(latest);
      setNotice(null);
    } catch {
      // A failed background check changes nothing; Save still checks the draft version.
    }
  }, [applyProjection, definitionId, loadedDraftVersion, t]);

  useEffect(() => {
    const onFocus = () => { void checkForOutsideChange(); };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void checkForOutsideChange();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [checkForOutsideChange]);

  useEffect(() => {
    if (readOnly) {
      setPaletteOpen(false);
      setPendingConnection(null);
      setPendingReconnect(null);
    }
  }, [readOnly]);

  const workingProjection = useMemo<WorkflowDesignerProjection | null>(() => {
    if (!projection || !localModel) return null;
    return { ...projection, model: localModel };
  }, [localModel, projection]);

  const defaultFixturesJson = useMemo(
    () => (localModel && projection
      ? buildDefaultWorkflowFixtureSetJson(localModel, projection.actionCatalog)
      : '{"fixtures":{}}'),
    [localModel, projection],
  );

  useEffect(() => {
    setFixturesJson(defaultFixturesJson);
  }, [defaultFixturesJson]);

  const selectedNode: WorkflowNode | null = useMemo(
    () => localModel?.nodes.find((node) => node.key === selectedNodeKey) ?? null,
    [localModel, selectedNodeKey],
  );
  const pendingConnectionFromNode: WorkflowNode | null = useMemo(
    () => (pendingConnection ? localModel?.nodes.find((node) => node.key === pendingConnection.fromNodeKey) ?? null : null),
    [localModel, pendingConnection],
  );
  const pendingReconnectFromNode: WorkflowNode | null = useMemo(
    () => (pendingReconnect ? localModel?.nodes.find((node) => node.key === pendingReconnect.fromNodeKey) ?? null : null),
    [localModel, pendingReconnect],
  );
  const pendingReconnectEdge = useMemo(
    () => (pendingReconnect ? localModel?.edges.find((edge) => edge.key === pendingReconnect.edgeKey) ?? null : null),
    [localModel, pendingReconnect],
  );

  const queueOps = useCallback((operations: unknown[]) => {
    if (readOnly || operations.length === 0) return;
    setPendingOperations((current) => [...current, ...operations]);
    setLocalModel((current) => (current ? applyWorkflowDraftOperationsLocal(current, operations) : current));
  }, [readOnly]);

  const updateView = useCallback((updater: DesignerViewState | ((current: DesignerViewState) => DesignerViewState)) => {
    if (readOnly) return;
    setView((current) => (typeof updater === 'function' ? updater(current) : updater));
  }, [readOnly]);

  const updateViewport = useCallback((viewport: DesignerViewport) => {
    updateView((current) => ({ ...current, viewport }));
  }, [updateView]);

  const saveDraft = useCallback(async () => {
    if (!projection || !isDirty || readOnly) return;
    setBusy(true);
    setNotice(null);
    try {
      let draftVersion = projection.draftVersion;
      if (pendingOperations.length > 0) {
        const result = await workflowsApi.applyDraftOperations(definitionId, draftVersion, pendingOperations);
        draftVersion = (result.record as { draftVersion: number }).draftVersion;
      }
      if (viewDirty) {
        await workflowsApi.saveDesignerView(definitionId, draftVersion, serializeDesignerView(view));
      }
      await load();
    } catch (error) {
      if (error instanceof WorkflowsApiError && error.code === 'WF_DEF_STALE_DRAFT_VERSION') {
        const message = t('workflows.editor.saveStale');
        setNotice(message);
        setLeaveError(message);
        await load();
      } else {
        const message = formatDeleteErrorMessage(error, t, 'workflows.editor.saveFailed');
        setNotice(message);
        setLeaveError(message);
      }
      throw error;
    } finally {
      setBusy(false);
    }
  }, [definitionId, isDirty, load, pendingOperations, projection, readOnly, t, view, viewDirty]);

  const openProperties = useCallback((nodeKey: string) => {
    setSelectedNodeKey(nodeKey);
    setPropertiesOpen(true);
  }, []);

  useWorkflowEditorOverlayDeepLink({
    enabled: Boolean(projection && localModel),
    definitionId,
    executeOpen,
    setExecuteOpen,
    secretReferencesOpen,
    setSecretReferencesOpen,
    startSettingsOpen,
    setStartSettingsOpen,
    paletteOpen,
    setPaletteOpen,
    aiPanelOpen,
    setAiPanelOpen,
    fixturesOpen: outputSchemaOpen,
    setFixturesOpen: setOutputSchemaOpen,
    propertiesOpen,
    setPropertiesOpen,
    selectedNodeKey,
    openProperties,
    dossierDefinitionId,
    openDossier: onOpenDossier,
  });

  const handleRenameNode = useCallback((nodeKey: string, newKey: string) => {
    if (readOnly || !localModel) return;
    try {
      const operations = buildRenameNodeOperations(localModel, nodeKey, newKey);
      if (operations.length === 0) {
        return;
      }
      queueOps(operations);
      updateView((current) => {
        const position = current.nodePositions[nodeKey];
        const { [nodeKey]: _removed, ...rest } = current.nodePositions;
        return {
          ...current,
          nodePositions: position === undefined
            ? rest
            : { ...rest, [newKey.trim()]: position },
        };
      });
      setSelectedNodeKey((current) => (current === nodeKey ? newKey.trim() : current));
      setNotice(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Rename failed.');
    }
  }, [localModel, queueOps, readOnly, updateView]);

  const handleBack = () => {
    if (isDirty) {
      setLeaveError(null);
      setLeaveOpen(true);
      return;
    }
    onBack();
  };

  const handleDropNode = (payload: WorkflowNodeDragPayload, position: { x: number; y: number }) => {
    if (readOnly || !localModel) return;
    const existingKeys = localModel.nodes.map((node) => node.key);
    const key = generateNodeKey(payload.nodeKind, existingKeys);
    let node = buildDefaultNode(payload.nodeKind, key);
    if (payload.actionKey && node.kind === 'ACTION' && node.actionRef && typeof node.actionRef === 'object') {
      const actionRef = node.actionRef as { action?: { actionKey?: string; actionVersion?: string } };
      node = { ...node, actionRef: { ...node.actionRef, action: { ...actionRef.action, actionKey: payload.actionKey } } };
    }
    queueOps([{ operationSchemaVersion: '1', type: 'ADD_NODE', node }]);
    updateView((current) => ({ ...current, nodePositions: { ...current.nodePositions, [key]: position } }));
  };

  const handleReconnectEdge = (edgeKey: string, fromNodeKey: string, toNodeKey: string, anchor: { x: number; y: number }) => {
    if (readOnly || !localModel) return;
    const existing = localModel.edges.find((edge) => edge.key === edgeKey);
    const fromNode = localModel.nodes.find((node) => node.key === fromNodeKey);
    if (!existing || !fromNode) return;

    const selectorType = existing.selector.type as EdgeSelectorType;
    const allowed = allowedSelectorTypesForSource(fromNode);
    const sourceChanged = fromNodeKey !== existing.fromNodeKey;
    const replacement = { ...existing, fromNodeKey, toNodeKey };

    queueOps([{
      operationSchemaVersion: '1',
      type: 'MODIFY_EDGE',
      edgeKey,
      replacement,
    }]);

    if (sourceChanged && !allowed.includes(selectorType)) {
      setPendingReconnect({ edgeKey, fromNodeKey, toNodeKey, anchor });
    }
  };

  const handleDataFlowChange = useCallback((state: DataFlowState | null) => {
    setDataFlowState(state);
  }, []);

  const applyGraphLayout = useCallback((mode: WorkflowGraphLayoutMode) => {
    if (!localModel || readOnly) {
      return;
    }
    const nodePositions = computeWorkflowGraphLayout(localModel, mode);
    updateView((current) => ({ ...current, nodePositions }));
    setActiveLayoutMode(mode);
    setFitViewRequestId((current) => current + 1);
  }, [localModel, readOnly, updateView]);

  const handleApplyAiOperations = useCallback((operations: unknown[]) => {
    if (readOnly || !localModel) return;
    queueOps(operations);
    // `applyGraphLayout` would read the pre-update `localModel` from its own closure (React state
    // updates from `queueOps` above are not yet visible here), so any newly added node would be
    // laid out against the OLD graph and miss its position. Compute the next model directly instead.
    const nextModel = applyWorkflowDraftOperationsLocal(localModel, operations);
    const nodePositions = computeWorkflowGraphLayout(nextModel, 'horizontal');
    updateView((current) => ({ ...current, nodePositions }));
    setActiveLayoutMode('horizontal');
    setFitViewRequestId((current) => current + 1);
  }, [localModel, queueOps, readOnly, updateView]);

  const executionEdgeStatusByKey = useMemo(
    () => (executionVisualState ? buildEdgeStatusByKey(executionVisualState) : undefined),
    [executionVisualState],
  );

  if (!projection || !localModel || !workingProjection) {
    return <div className="p-6 text-sm text-slate-500">{t('workflows.editor.loading')}</div>;
  }

  const existingEdgeKeys = localModel.edges.map((edge) => edge.key);

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 border-b border-slate-200 bg-white px-3 py-[9px]">
        <div className="flex min-h-8 min-w-0 items-center justify-between gap-2 font-sans text-xs font-semibold text-slate-500 select-none">
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <WorkspaceBackIcon
              ariaLabel={t('workflows.editor.backAria')}
              title={t('workflows.editor.backTitle')}
              onClick={handleBack}
            />
            <span
              className="min-w-0 truncate font-mono text-xs font-semibold text-slate-700"
              dir="ltr"
              title={projection.definition.key}
            >
              {projection.definition.key}
            </span>
            <WorkflowPublishedSwitch
              definitionId={definitionId}
              projection={workingProjection}
              disabled={busy || isDirty}
              onChanged={() => {
                void load();
                onPublicationChanged?.();
              }}
            />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <AppButton
              intent="primary"
              size="sm"
              disabled={!isDirty || busy || readOnly}
              onClick={() => { void saveDraft(); }}
              title={readOnly ? t('workflows.editor.unpublishToEdit') : isDirty ? t('workflows.editor.saveDraftTitle') : t('workflows.editor.noUnsavedChanges')}
            >
              <Save className="h-3.5 w-3.5" /> {t('actions.save')}
            </AppButton>
          </div>
        </div>
      </header>

      {notice ? <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-800">{notice}</div> : null}
      {readOnly ? <div className="border-b border-slate-200 bg-slate-50 px-4 py-1.5 text-xs text-slate-600">{t('workflows.editor.readOnlyNotice')}</div> : null}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          className="relative min-h-0 flex-1 overflow-hidden"
          onPointerEnter={() => { void checkForOutsideChange(); }}
        >
        <GraphCanvas
          model={localModel}
          view={view}
          initialViewport={initialViewport}
          viewportSessionKey={definitionId}
          fitViewRequestId={fitViewRequestId}
          activeLayoutMode={activeLayoutMode}
          onApplyLayout={applyGraphLayout}
          readOnly={readOnly}
          selectedNodeKey={selectedNodeKey}
          nodeStatusByKey={executionVisualState?.nodeStatusByKey}
          edgeStatusByKey={executionEdgeStatusByKey}
          endOverlay={(
            <>
              <CanvasToolbar.Group fullWidthButtons>
                <WorkflowDossierButton
                  definitionId={definitionId}
                  workflowKey={projection.definition.key}
                  variant="header"
                  disabled={busy}
                  onOpen={() => onOpenDossier(definitionId)}
                />
                <AppButton intent={paletteOpen ? 'toggle-on' : 'toggle-off'} size="sm" disabled={readOnly || busy} title={readOnly ? t('workflows.editor.unpublishToEdit') : undefined} onClick={() => setPaletteOpen((v) => !v)}>
                  <Blocks className="h-3.5 w-3.5" /> <span className="max-sm:sr-only">{t('workflows.editor.toolbox')}</span>
                </AppButton>
              </CanvasToolbar.Group>
              <CanvasToolbar.Group fullWidthButtons>
                <AppButton intent={secretReferencesOpen ? 'toggle-on' : 'toggle-off'} size="sm" disabled={busy} onClick={() => setSecretReferencesOpen((v) => !v)}>
                  <Lock className="h-3.5 w-3.5" /> <span className="max-sm:sr-only">{t('workflows.editor.secrets')}</span>
                </AppButton>
                <AppButton intent={startSettingsOpen ? 'toggle-on' : 'toggle-off'} size="sm" disabled={busy} onClick={() => setStartSettingsOpen((v) => !v)}>
                  <Rocket className="h-3.5 w-3.5" /> <span className="max-sm:sr-only">{t('workflows.editor.start')}</span>
                </AppButton>
              </CanvasToolbar.Group>
              <CanvasToolbar.Group layout="stack" fullWidthButtons>
                <AppButton
                  intent={executeOpen ? 'toggle-on' : 'toggle-off'}
                  size="sm"
                  disabled={isDirty || busy}
                  title={isDirty ? t('workflows.editor.saveBeforeExecute') : undefined}
                  onClick={() => setExecuteOpen((v) => !v)}
                >
                  <Play className="h-3.5 w-3.5" /> <span className="max-sm:sr-only">{t('workflows.editor.execute')}</span>
                </AppButton>
                <AppButton
                  intent={outputSchemaOpen ? 'toggle-on' : 'toggle-off'}
                  size="sm"
                  disabled={isDirty || busy}
                  title={isDirty ? t('workflows.editor.saveBeforeOutputSchema') : t('workflows.editor.outputSchemaTitle')}
                  onClick={() => setOutputSchemaOpen(true)}
                >
                  <Braces className="h-3.5 w-3.5" /> <span className="max-sm:sr-only">{t('workflows.editor.outputSchema')}</span>
                </AppButton>
                <AppButton
                  intent={aiPanelOpen ? 'toggle-on' : 'toggle-off'}
                  size="sm"
                  onClick={() => setAiPanelOpen((v) => !v)}
                  title={t('workflows.editor.aiAssistantTitle')}
                >
                  <Bot className="h-3.5 w-3.5" /> <span className="max-sm:sr-only">{t('workflows.editor.aiAssistant')}</span>
                </AppButton>
              </CanvasToolbar.Group>
            </>
          )}
          onSelectNode={setSelectedNodeKey}
          onMoveNode={(nodeKey, position) => {
            setActiveLayoutMode(null);
            updateView((current) => ({
              ...current,
              nodePositions: { ...current.nodePositions, [nodeKey]: position },
            }));
          }}
          onViewportChange={updateViewport}
          onRemoveEdge={(edgeKey) => queueOps([{ operationSchemaVersion: '1', type: 'REMOVE_EDGE', edgeKey }])}
          onReconnectEdge={handleReconnectEdge}
          onDropNode={handleDropNode}
          onConnectNodes={(fromNodeKey, toNodeKey, anchor) => setPendingConnection({ fromNodeKey, toNodeKey, anchor })}
          onOpenNodeProperties={openProperties}
          onRenameNode={handleRenameNode}
          onRemoveNode={(nodeKey) => {
            queueOps([{ operationSchemaVersion: '1', type: 'REMOVE_NODE', nodeKey }]);
            setSelectedNodeKey(null);
            setPropertiesOpen(false);
          }}
        />
        </div>
        {aiPanelOpen ? (
          <WorkflowDesignerAiPanel
            model={localModel}
            actionCatalog={projection.actionCatalog}
            readOnly={readOnly}
            onApplyOperations={handleApplyAiOperations}
          />
        ) : null}
      </div>

      <WorkflowSecretReferencesPanel
        open={secretReferencesOpen}
        onClose={() => setSecretReferencesOpen(false)}
        onChanged={() => void loadSecretReferences()}
      />

      <WorkflowStartSettingsPanel
        open={startSettingsOpen}
        onClose={() => setStartSettingsOpen(false)}
        definitionId={definitionId}
        projection={workingProjection}
        start={localModel.start}
        readOnly={readOnly}
        onSave={(start) => queueOps([{ operationSchemaVersion: '1', type: 'CHANGE_START', start }])}
      />

      <WorkflowPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        existingKeys={localModel.nodes.map((node) => node.key)}
        actionCatalog={projection.actionCatalog}
        onAddNode={(node) => queueOps([{ operationSchemaVersion: '1', type: 'ADD_NODE', node }])}
      />

      <NodePropertiesFloatingPanel
        open={propertiesOpen && !!selectedNode}
        onClose={() => setPropertiesOpen(false)}
        definitionId={definitionId}
        model={localModel}
        selectedNode={selectedNode}
        actionCatalog={projection.actionCatalog}
        secretReferences={secretReferences}
        dataSources={dataSources}
        edgeApis={edgeApis}
        dataFlowState={dataFlowState}
        busy={busy}
        readOnly={readOnly}
        onModifyNode={(nodeKey, replacement) => queueOps([{ operationSchemaVersion: '1', type: 'MODIFY_NODE', nodeKey, replacement }])}
      />

      {pendingConnection && pendingConnectionFromNode ? (
        <EdgeSelectorPopover
          anchor={pendingConnection.anchor}
          fromNode={pendingConnectionFromNode}
          toNodeKey={pendingConnection.toNodeKey}
          definitionId={definitionId}
          existingEdgeKeys={existingEdgeKeys}
          onSubmit={(edge) => {
            queueOps([{ operationSchemaVersion: '1', type: 'ADD_EDGE', edge }]);
            setPendingConnection(null);
          }}
          onClose={() => setPendingConnection(null)}
        />
      ) : null}

      {pendingReconnect && pendingReconnectFromNode && pendingReconnectEdge ? (
        <EdgeSelectorPopover
          mode="reconnect"
          edgeKey={pendingReconnect.edgeKey}
          initialSelector={pendingReconnectEdge.selector}
          anchor={pendingReconnect.anchor}
          fromNode={pendingReconnectFromNode}
          toNodeKey={pendingReconnect.toNodeKey}
          definitionId={definitionId}
          existingEdgeKeys={existingEdgeKeys}
          onSubmit={(edge) => {
            queueOps([{
              operationSchemaVersion: '1',
              type: 'MODIFY_EDGE',
              edgeKey: edge.key,
              replacement: edge,
            }]);
            setPendingReconnect(null);
          }}
          onClose={() => setPendingReconnect(null)}
        />
      ) : null}

      <WorkflowExecuteFixtureDialog
        open={outputSchemaOpen}
        onClose={() => setOutputSchemaOpen(false)}
        value={fixturesJson}
        onChange={setFixturesJson}
        documentKey={`workflow-fixtures-${definitionId}-${projection.draftVersion}`}
      />

      <WorkflowExecutePanel
        open={executeOpen}
        onClose={() => setExecuteOpen(false)}
        definitionId={definitionId}
        draftVersion={projection.draftVersion}
        model={localModel}
        fixturesJson={fixturesJson}
        onExecutionVisualChange={setExecutionVisualState}
        onDataFlowChange={handleDataFlowChange}
      />

      <ConfirmDialogShell
        open={leaveOpen}
        size="md"
        title={t('workflows.confirm.leave.title')}
        icon={<Save className="h-4 w-4" />}
        iconToneClassName="text-amber-600"
        tone="default"
        onClose={() => setLeaveOpen(false)}
        isConfirming={busy}
        error={leaveError}
        footer={(
          <>
            <AppButton autoFocus intent="cancel" size="sm" onClick={() => setLeaveOpen(false)} disabled={busy}>
              <X className="h-3.5 w-3.5" aria-hidden />
              {t('actions.cancel')}
            </AppButton>
            {/* Shown at the start, but Cancel stays first in focus order so Enter never drops the draft. */}
            <AppButton
              intent="destructive-soft"
              size="sm"
              className="-order-1 me-auto"
              onClick={() => { setLeaveOpen(false); onBack(); }}
              disabled={busy}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              {t('workflows.confirm.leave.discard')}
            </AppButton>
            <AppButton
              intent="primary"
              size="sm"
              disabled={busy}
              onClick={() => {
                setLeaveError(null);
                void saveDraft()
                  .then(() => {
                    setLeaveOpen(false);
                    onBack();
                  })
                  .catch(() => {
                    // saveDraft set the message; keep the dialog open.
                  });
              }}
            >
              {busy
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                : <Save className="h-3.5 w-3.5" aria-hidden />}
              {busy ? t('actions.saving') : t('actions.save')}
            </AppButton>
          </>
        )}
      >
        <p className={`text-start text-sm ${TEXT_DEFAULT_CLASS}`}>{t('workflows.confirm.leave.body')}</p>
      </ConfirmDialogShell>

      <WorkflowWorkspaceMetadataFooter
        createdAt={projection.definition.createdAt}
        createdBy={projection.definition.createdBy}
        updatedAt={projection.definition.updatedAt}
        updatedBy={projection.definition.updatedBy}
        publicationStatus={projection.publicationStatus}
      />
    </div>
  );
};
