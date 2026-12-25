import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Pause, Play, RotateCcw, XCircle } from 'lucide-react';
import { WorkspaceBackIcon } from '../../../shared/ui/WorkspaceBackIcon';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { AppButton, ConfirmDialogShell, DestructiveConfirmBody, QueryErrorPanel, UiSegmentedControl } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
} from '../../../shared/ui/neutralTones';
import { workflowStatusLabel } from '../lib/workflowStatusLabel';
import { workflowStatusToneClass } from '../lib/workflowStatusTone';
import { workflowsApi } from '../api/workflowsApi';
import { workflowProofApi, workflowRuntimeApi, WorkflowRuntimeApiError } from '../api/workflowRuntimeApi';
import type { WorkflowInstanceInspectTarget, WorkflowInstanceInspection, WorkflowModel, WorkflowProofEntry } from '../types';
import { GraphCanvas, type NodeRuntimeStatus } from './GraphCanvas';
import { buildEdgeStatusByKey, reduceProofAndNodeInstances } from '../lib/executionVisualization';
import { WorkflowExecutionTimeline } from './WorkflowExecutionTimeline';
import { WorkflowNodeTraceLog } from './WorkflowNodeTraceLog';

type PendingAction = { kind: 'cancel' } | { kind: 'force-new-invocation'; nodeInstanceId: number };

export const WorkflowInstanceInspectPanel: React.FC<{
  instance: WorkflowInstanceInspectTarget;
  onBack: () => void;
  onInstanceMutated?: () => void;
}> = ({ instance, onBack, onInstanceMutated }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const [inspection, setInspection] = useState<WorkflowInstanceInspection | null>(null);
  const [model, setModel] = useState<WorkflowModel | null>(null);
  const [proof, setProof] = useState<WorkflowProofEntry[]>([]);
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'graph' | 'timeline'>('graph');

  const load = useCallback(async () => {
    try {
      const [inspectResult, revisionResult, proofResult] = await Promise.all([
        workflowRuntimeApi.inspect(instance.id),
        workflowsApi.getRevision(instance.workflowRevisionId),
        workflowProofApi.getProof(instance.id),
      ]);
      setInspection(inspectResult);
      setModel(JSON.parse(revisionResult.revision.definitionJson) as WorkflowModel);
      setProof(proofResult.entries);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, [instance.id, instance.workflowRevisionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const isLiveInstance = inspection?.instance.status === 'RUNNING' || inspection?.instance.status === 'CREATED';

  useEffect(() => {
    if (!isLiveInstance) return;
    const intervalId = setInterval(() => {
      if (!document.hidden) void load();
    }, 1500);
    return () => clearInterval(intervalId);
  }, [isLiveInstance, load]);

  const executionVisualState = useMemo(
    () => (inspection ? reduceProofAndNodeInstances(proof, inspection.nodeInstances) : null),
    [inspection, proof],
  );

  const nodeStatusByKey = useMemo<Record<string, NodeRuntimeStatus>>(
    () => executionVisualState?.nodeStatusByKey ?? {},
    [executionVisualState],
  );

  const edgeStatusByKey = useMemo(
    () => (executionVisualState ? buildEdgeStatusByKey(executionVisualState) : undefined),
    [executionVisualState],
  );

  const selectedNode = useMemo(
    () => inspection?.nodeInstances.find((n) => n.semanticNodeKey === selectedNodeKey) ?? null,
    [inspection, selectedNodeKey],
  );
  const selectedNodeAttempts = selectedNode ? inspection?.attemptsByNodeInstanceId[selectedNode.id] ?? [] : [];
  const selectedNodeTrace = useMemo(
    () => (selectedNode ? proof.filter((entry) => entry.nodeInstanceId === selectedNode.id) : []),
    [proof, selectedNode],
  );

  const openAction = (action: PendingAction) => {
    setActionError(null);
    setPendingAction(action);
  };

  /** A confirmed action reports a failure in its dialog, which stays open; a toolbar action uses the notice line. */
  const withBusyGuard = async (action: () => Promise<void>, confirmed = false) => {
    const report = confirmed ? setActionError : setNotice;
    setBusy(true);
    setNotice(null);
    setActionError(null);
    try {
      await action();
      await load();
      onInstanceMutated?.();
      if (confirmed) setPendingAction(null);
    } catch (error) {
      if (error instanceof WorkflowRuntimeApiError && error.code === 'WF_EXEC_STALE_STATE_VERSION') {
        report(t('workflows.dossier.stale'));
        await load();
        onInstanceMutated?.();
      } else {
        report(formatDeleteErrorMessage(error, t, 'workflows.dossier.actionFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  if (!inspection || !model) {
    return loadFailed ? (
      <QueryErrorPanel message={t('workflows.dossier.runLoadFailed')} onRetry={() => { void load(); }} />
    ) : (
      <p role="status" className={`flex h-48 items-center justify-center gap-2 p-6 text-sm ${TEXT_MUTED_CLASS}`}>
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        {t('workflows.dossier.runLoading')}
      </p>
    );
  }

  const { instance: liveInstance } = inspection;
  const canSuspend = liveInstance.status === 'RUNNING';
  const canResume = liveInstance.status === 'SUSPENDED';
  const canCancel = liveInstance.status === 'CREATED' || liveInstance.status === 'RUNNING' || liveInstance.status === 'SUSPENDED';
  const forceRetryNodeId = pendingAction?.kind === 'force-new-invocation' ? pendingAction.nodeInstanceId : null;
  const forceRetryNode = inspection.nodeInstances.find((node) => node.id === forceRetryNodeId);
  const canForceRetry = forceRetryNode?.status === 'RUNNING';

  return (
    <div className="flex min-h-[32rem] flex-1 flex-col">
      <header className={`flex shrink-0 flex-wrap items-start justify-between gap-3 border-b px-4 py-3 ${BORDER_DEFAULT_CLASS} ${SURFACE_BG_CLASS}`}>
        <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
          <WorkspaceBackIcon ariaLabel={t('workflows.dossier.back')} onClick={onBack} className="self-start" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold">
              <bdi className="truncate font-mono">{instance.workflowDefinitionKey}</bdi>
              <span className={`rounded border px-1.5 py-0.5 text-xs font-semibold ${workflowStatusToneClass(liveInstance.status)}`}>{workflowStatusLabel(t, liveInstance.status)}</span>
            </div>
            <div className={`text-xs ${TEXT_MUTED_CLASS}`}>
              {interpolateOperationsTemplate(t('workflows.dossier.runNumber'), { id: liveInstance.id })}
              {' · '}
              {interpolateOperationsTemplate(t('workflows.dossier.revisionNumber'), { number: instance.revisionNumber.toLocaleString(locale) })}
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap gap-2 lg:shrink-0">
          <UiSegmentedControl
            ariaLabel={t('workflows.dossier.viewAria')}
            items={[
              { id: 'graph', label: t('workflows.dossier.graph') },
              { id: 'timeline', label: t('workflows.dossier.timeline') },
            ]}
            selectedKey={viewMode}
            onSelectionChange={(key) => setViewMode(key === 'timeline' ? 'timeline' : 'graph')}
          />
          <AppButton size="sm" intent="secondary" disabled={busy || !canSuspend} onClick={() => withBusyGuard(() => workflowRuntimeApi.suspend(liveInstance.id, liveInstance.stateVersion).then(() => undefined))}>
            <Pause className="h-3.5 w-3.5" aria-hidden />
            {t('workflows.dossier.suspend')}
          </AppButton>
          <AppButton size="sm" intent={canResume ? 'primary' : 'secondary'} disabled={busy || !canResume} onClick={() => withBusyGuard(() => workflowRuntimeApi.resume(liveInstance.id, liveInstance.stateVersion).then(() => undefined))}>
            <Play className="h-3.5 w-3.5" aria-hidden />
            {t('workflows.dossier.resume')}
          </AppButton>
          <AppButton size="sm" intent="destructive-soft" disabled={busy || !canCancel} onClick={() => openAction({ kind: 'cancel' })}>
            <XCircle className="h-3.5 w-3.5" aria-hidden />
            {t('workflows.confirm.cancelRun.title')}
          </AppButton>
        </div>
      </header>

      {notice || loadFailed ? (
        <p role="alert" className="shrink-0 px-4 py-1.5 text-xs font-semibold text-amber-800">
          <bdi>{notice ?? t('workflows.dossier.refreshFailed')}</bdi>
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {viewMode === 'graph' ? (
            <GraphCanvas
              model={model}
              view={{ nodePositions: {} }}
              selectedNodeKey={selectedNodeKey}
              onSelectNode={setSelectedNodeKey}
              onMoveNode={() => undefined}
              onRemoveEdge={() => undefined}
              readOnly
              nodeStatusByKey={nodeStatusByKey}
              edgeStatusByKey={edgeStatusByKey}
            />
          ) : (
            <div className="w-full">
              <WorkflowExecutionTimeline proof={proof} nodeInstances={inspection.nodeInstances} onSelectNode={setSelectedNodeKey} />
            </div>
          )}
        </div>

        <aside className={`flex max-h-[45%] w-full shrink-0 flex-col overflow-y-auto border-t md:max-h-none md:w-80 md:border-s md:border-t-0 lg:w-96 ${BORDER_DEFAULT_CLASS} ${SURFACE_BG_CLASS}`}>
          {selectedNode ? (
            <section className="p-3 text-sm">
              <h3 className={`mb-1 font-mono font-semibold ${TEXT_DEFAULT_CLASS}`}><bdi>{selectedNode.semanticNodeKey}</bdi></h3>
              <div className="mb-2 text-xs">
                <span className={`rounded border px-1 py-0.5 font-semibold ${workflowStatusToneClass(selectedNode.status)}`}>{workflowStatusLabel(t, selectedNode.status)}</span>
              </div>
              {selectedNode.status === 'RETRYING' ? (
                <AppButton size="sm" intent="primary" disabled={busy} onClick={() => withBusyGuard(() => workflowRuntimeApi.retryNode(selectedNode.id, selectedNode.stateVersion).then(() => undefined))}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                  {t('workflows.dossier.retryNow')}
                </AppButton>
              ) : null}
              {selectedNode.status === 'RUNNING' ? (
                <AppButton size="sm" intent="warning" disabled={busy} onClick={() => openAction({ kind: 'force-new-invocation', nodeInstanceId: selectedNode.id })}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                  {t('workflows.confirm.forceRetry.title')}
                </AppButton>
              ) : null}
              {selectedNodeAttempts.length > 0 ? (
                <div className="mt-3">
                  <div className={`text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>{t('workflows.dossier.attempts')}</div>
                  <ul className="mt-1 space-y-1">
                    {selectedNodeAttempts.map((attempt) => (
                      <li key={attempt.id} className={`text-xs ${TEXT_SECONDARY_CLASS}`}>
                        <bdi className="font-mono">#{attempt.id}</bdi> {workflowStatusLabel(t, attempt.status)}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="mt-3">
                <div className={`text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>{t('workflows.dossier.trace')}</div>
                <div className="mt-1">
                  <WorkflowNodeTraceLog entries={selectedNodeTrace} />
                </div>
              </div>
            </section>
          ) : (
            <div className={`p-3 text-xs ${TEXT_MUTED_CLASS}`}>{t('workflows.dossier.pickStep')}</div>
          )}
        </aside>
      </div>

      {pendingAction?.kind === 'cancel' ? (
        <ConfirmDialogShell
          size="md"
          title={t('workflows.confirm.cancelRun.title')}
          icon={<XCircle className="h-4 w-4" />}
          cancelLabel={t('actions.close')}
          confirmLabel={t('workflows.confirm.cancelRun.title')}
          confirmIcon={<XCircle className="h-3.5 w-3.5" />}
          confirmDisabled={!canCancel}
          isConfirming={busy}
          error={actionError}
          onClose={() => setPendingAction(null)}
          onConfirm={() => {
            void withBusyGuard(() => workflowRuntimeApi.cancel(liveInstance.id, liveInstance.stateVersion).then(() => undefined), true);
          }}
        >
          <DestructiveConfirmBody
            question={t('workflows.confirm.cancelRun.question')}
            warning={t('workflows.confirm.cancelRun.warning')}
            entityName={`#${liveInstance.id}`}
          />
        </ConfirmDialogShell>
      ) : null}

      {pendingAction?.kind === 'force-new-invocation' ? (
        <ConfirmDialogShell
          size="md"
          title={t('workflows.confirm.forceRetry.title')}
          icon={<RotateCcw className="h-4 w-4" />}
          cancelLabel={t('actions.close')}
          confirmLabel={t('workflows.confirm.forceRetry.title')}
          confirmIcon={<RotateCcw className="h-3.5 w-3.5" />}
          confirmDisabled={!canForceRetry}
          isConfirming={busy}
          error={actionError}
          onClose={() => setPendingAction(null)}
          onConfirm={() => {
            const action = pendingAction;
            void withBusyGuard(() => workflowRuntimeApi.forceNewInvocation(action.nodeInstanceId, `operator-${Date.now()}`).then(() => undefined), true);
          }}
        >
          <DestructiveConfirmBody
            question={t('workflows.confirm.forceRetry.question')}
            warning={t('workflows.confirm.forceRetry.warning')}
            entityName={forceRetryNode?.semanticNodeKey}
          />
        </ConfirmDialogShell>
      ) : null}
    </div>
  );
};
