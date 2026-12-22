import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import {
  AppButton,
  FloatingPanelShell,
  type FloatingPanelShellHandle,
  WorkspaceHorizontalSplitHandle,
  WORKSPACE_SPLIT_PANEL_KEYS,
  useWorkspaceHorizontalSplitPanel,
} from '../../../shared/ui';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { MonacoEditorPanel } from '../../../shared/ui/MonacoEditorPanel';
import { workflowsApi, WorkflowsApiError } from '../api/workflowsApi';
import { buildDefaultWorkflowInputJson } from '../lib/buildDefaultWorkflowInput';
import {
  activeStepIdForEvidenceIndex,
  buildDataFlowFromSimulationEvidence,
  type DataFlowState,
} from '../lib/executionDataFlow';
import {
  inferFailedNodeKeyFromEvidence,
  reduceSimulationEvidence,
  type ExecutionVisualState,
} from '../lib/executionVisualization';
import type { JsonValue, WorkflowExecuteEvidenceEntry, WorkflowModel } from '../types';

const EXECUTION_REPLAY_STEP_MS = 320;

const WORKFLOW_INPUT_MONACO_OPTIONS = {
  fontSize: 12,
  fontFamily: '"JetBrains Mono", "Fira Code", monospace',
  minimap: { enabled: false },
  lineNumbers: 'on',
  scrollBeyondLastLine: false,
  automaticLayout: true,
  tabSize: 2,
  padding: { top: 0, bottom: 0 },
  wordWrap: 'on',
  domReadOnly: false,
  readOnly: false,
  glyphMargin: false,
  folding: true,
  lineDecorationsWidth: 4,
  renderLineHighlight: 'none',
  overviewRulerLanes: 0,
  hideCursorInOverviewRuler: true,
  scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
} as const;

const EXECUTE_PANEL_BOUNDS = { minWidth: 420, maxWidth: 960, minHeight: 360, maximizeInset: 24 };

/** Server code of a refused run, for support and search; plain HTTP failures have none. */
const runErrorCode = (err: unknown): string | null => (
  err instanceof WorkflowsApiError && err.code && !err.code.startsWith('HTTP_') ? err.code : null
);

const PANE_TITLE_CLASS = `shrink-0 px-3 py-2 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`;
const CODE_BLOCK_CLASS = 'whitespace-pre-wrap break-words font-mono text-xs';

type WorkflowExecutePanelProps = {
  open: boolean;
  onClose: () => void;
  definitionId: number;
  draftVersion: number;
  model: WorkflowModel;
  fixturesJson: string;
  onExecutionVisualChange?: (state: ExecutionVisualState | null) => void;
  onDataFlowChange?: (state: DataFlowState | null) => void;
};

export const WorkflowExecutePanel: React.FC<WorkflowExecutePanelProps> = ({
  open,
  onClose,
  definitionId,
  draftVersion,
  model,
  fixturesJson,
  onExecutionVisualChange,
  onDataFlowChange,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const panelRef = useRef<FloatingPanelShellHandle>(null);
  const autoMinimizedRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const replayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const defaultWorkflowInputJson = useMemo(() => buildDefaultWorkflowInputJson(model), [model]);
  const [workflowInputJson, setWorkflowInputJson] = useState(defaultWorkflowInputJson);
  const [busy, setBusy] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [outcome, setOutcome] = useState<unknown>(null);
  const [evidence, setEvidence] = useState<WorkflowExecuteEvidenceEntry[]>([]);
  const [missing, setMissing] = useState<Array<{ nodeKey: string; resolvedActionRef?: { actionKey: string; actionVersion: string } }>>([]);
  const [error, setError] = useState<{ message: string; code: string | null } | null>(null);

  const inputHeightSplit = useWorkspaceHorizontalSplitPanel({
    panelKey: WORKSPACE_SPLIT_PANEL_KEYS.workflowExecuteInputHeight,
    defaultSize: 220,
    minSize: 120,
    maxSize: 720,
    measure: 'leading',
    containerRef,
    displayClassName: 'block',
  });

  useEffect(() => {
    if (!open) return;
    setWorkflowInputJson(defaultWorkflowInputJson);
    setOutcome(null);
    setEvidence([]);
    setMissing([]);
    setError(null);
  }, [defaultWorkflowInputJson, definitionId, draftVersion, open]);

  useEffect(
    () => () => {
      if (replayTimerRef.current) {
        clearTimeout(replayTimerRef.current);
      }
    },
    [],
  );

  const replayEvidence = useCallback((entries: WorkflowExecuteEvidenceEntry[], runOutcome: unknown, workflowInput: unknown) => {
    if (replayTimerRef.current) {
      clearTimeout(replayTimerRef.current);
      replayTimerRef.current = null;
    }

    const steps = buildDataFlowFromSimulationEvidence(entries, { workflowInput: workflowInput as JsonValue, outcome: runOutcome });
    if (entries.length === 0) {
      setIsReplaying(false);
      onExecutionVisualChange?.(null);
      onDataFlowChange?.(null);
      return;
    }

    setIsReplaying(true);

    const failedNodeKey = runOutcome && typeof runOutcome === 'object' && (runOutcome as { status?: string }).status === 'FAILED'
      ? inferFailedNodeKeyFromEvidence(entries)
      : null;

    const publishReplay = (evidenceIndex: number) => {
      onExecutionVisualChange?.(reduceSimulationEvidence(entries, evidenceIndex, {
        markFailedNodeKey: evidenceIndex >= entries.length ? failedNodeKey : null,
      }));
      onDataFlowChange?.({
        steps,
        activeStepId: activeStepIdForEvidenceIndex(steps, evidenceIndex),
      });
    };

    let step = 0;
    const tick = () => {
      step += 1;
      publishReplay(step);
      if (step < entries.length) {
        replayTimerRef.current = setTimeout(tick, EXECUTION_REPLAY_STEP_MS);
      } else {
        setIsReplaying(false);
      }
    };

    publishReplay(0);
    replayTimerRef.current = setTimeout(tick, EXECUTION_REPLAY_STEP_MS);
  }, [onDataFlowChange, onExecutionVisualChange]);

  const run = useCallback(async () => {
    let workflowInput: unknown;
    let fixtureSet: unknown;
    try {
      workflowInput = JSON.parse(workflowInputJson);
    } catch {
      setError({ message: t('workflows.execute.inputInvalid'), code: null });
      return;
    }
    try {
      fixtureSet = JSON.parse(fixturesJson);
    } catch {
      setError({ message: t('workflows.execute.fixturesInvalid'), code: null });
      return;
    }
    setBusy(true);
    setIsReplaying(false);
    setError(null);
    setOutcome(null);
    setEvidence([]);
    setMissing([]);
    onExecutionVisualChange?.(null);
    onDataFlowChange?.(null);
    try {
      const result = await workflowsApi.runWorkflowExecute({
        source: { type: 'DRAFT', workflowDefinitionId: definitionId, expectedDraftVersion: draftVersion },
        mode: { type: 'FULL', workflowInput },
        fixtureSet,
      });
      setOutcome(result.outcome);
      const nextEvidence = result.evidence as WorkflowExecuteEvidenceEntry[];
      setEvidence(nextEvidence);
      setMissing(result.missingFixturePaths as typeof missing);
      replayEvidence(nextEvidence, result.outcome, workflowInput);
    } catch (err) {
      setError({ message: formatDeleteErrorMessage(err, t, 'workflows.execute.failed'), code: runErrorCode(err) });
      onExecutionVisualChange?.(null);
      onDataFlowChange?.(null);
    } finally {
      setBusy(false);
    }
  }, [definitionId, draftVersion, fixturesJson, onDataFlowChange, onExecutionVisualChange, replayEvidence, t, workflowInputJson]);

  const isRunning = busy || isReplaying;

  useEffect(() => {
    if (!open) {
      autoMinimizedRef.current = false;
      return;
    }

    if (isRunning) {
      if (!autoMinimizedRef.current) {
        panelRef.current?.minimize();
        autoMinimizedRef.current = true;
      }
      return;
    }

    if (autoMinimizedRef.current) {
      panelRef.current?.restore();
      autoMinimizedRef.current = false;
    }
  }, [isRunning, open]);

  return (
    <FloatingPanelShell
      ref={panelRef}
      open={open}
      onClose={() => {
        if (replayTimerRef.current) {
          clearTimeout(replayTimerRef.current);
          replayTimerRef.current = null;
        }
        setIsReplaying(false);
        autoMinimizedRef.current = false;
        onClose();
      }}
      title={t('workflows.editor.execute')}
      titleIcon={<Play className="h-4 w-4 text-indigo-600" />}
      headerExtra={isRunning ? <Loader2 className="ms-2 h-3.5 w-3.5 animate-spin text-indigo-600" aria-hidden /> : undefined}
      bounds={EXECUTE_PANEL_BOUNDS}
      defaultWidth={520}
      defaultHeight={620}
      initialPosition="center"
      minimizedAnchor="bottom-left"
      zIndexClassName="z-[91]"
      headerClassName="h-10 px-3"
      titleClassName="text-sm font-semibold"
      dragFromHeaderOnly
      footer={(
        <div className="flex justify-end px-3 py-2">
          <AppButton intent="primary" size="sm" disabled={busy} onClick={() => { void run(); }}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
            {busy ? t('workflows.execute.running') : t('workflows.execute.run')}
          </AppButton>
        </div>
      )}
    >
      <div
        ref={containerRef}
        className={`flex h-full min-h-0 flex-col overflow-hidden ${inputHeightSplit.isResizing ? 'select-none' : ''}`}
      >
        <section
          className="flex min-h-0 flex-col overflow-hidden"
          style={{ height: `${inputHeightSplit.size}px` }}
        >
          <h3 className={PANE_TITLE_CLASS}>{t('workflows.execute.input')}</h3>
          <div className="min-h-0 flex-1 overflow-hidden" data-floating-panel-drag-exclude>
            <MonacoEditorPanel
              documentKey={`workflow-input-${definitionId}-${draftVersion}`}
              defaultLanguage="json"
              language="json"
              value={workflowInputJson}
              onChange={(value) => setWorkflowInputJson(value ?? '')}
              options={WORKFLOW_INPUT_MONACO_OPTIONS}
            />
          </div>
        </section>

        <WorkspaceHorizontalSplitHandle
          {...inputHeightSplit.splitHandleProps}
          displayClassName="block"
          title={t('workflows.execute.resize')}
        />

        <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <h3 className={PANE_TITLE_CLASS}>{t('workflows.execute.output')}</h3>
          <div className="flex min-h-0 flex-1 select-text flex-col gap-3 overflow-y-auto px-3 pb-3">
            {error ? (
              <div role="alert" className="text-xs text-rose-600">
                <p className="font-semibold"><bdi>{error.message}</bdi></p>
                {error.code ? <p className="mt-1 font-mono"><bdi>{error.code}</bdi></p> : null}
              </div>
            ) : null}

            {missing.length > 0 ? (
              <div className="text-xs text-amber-800">
                <p className="font-semibold">
                  {interpolateOperationsTemplate(t('workflows.execute.missingFixtures'), {
                    count: missing.length.toLocaleString(locale),
                  })}
                </p>
                <p className="mt-0.5">{t('workflows.execute.missingFixturesHint')}</p>
                <ul className="mt-1 space-y-0.5 font-mono">
                  {missing.map((entry) => (
                    <li key={entry.nodeKey}>
                      <bdi>
                        {entry.nodeKey}
                        {entry.resolvedActionRef ? ` (${entry.resolvedActionRef.actionKey}@${entry.resolvedActionRef.actionVersion})` : ''}
                      </bdi>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {outcome ? (
              <pre dir="ltr" className={`${CODE_BLOCK_CLASS} ${TEXT_DEFAULT_CLASS}`}>{JSON.stringify(outcome, null, 2)}</pre>
            ) : busy ? (
              <p role="status" className={`flex items-center gap-2 text-xs ${TEXT_MUTED_CLASS}`}>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                {t('workflows.execute.running')}
              </p>
            ) : !error ? (
              <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('workflows.execute.outputEmpty')}</p>
            ) : null}

            {evidence.length > 0 ? (
              <div>
                <h4 className={`text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>{t('workflows.execute.trace')}</h4>
                <pre dir="ltr" className={`mt-1 ${CODE_BLOCK_CLASS} ${TEXT_SECONDARY_CLASS}`}>
                  {evidence.map((entry) => `#${entry.sequence} ${entry.type}${entry.nodeKey ? ` [${entry.nodeKey}]` : ''}`).join('\n')}
                </pre>
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </FloatingPanelShell>
  );
};
