import React, { useMemo, useRef, useState } from 'react';
import { Check, Loader2, Settings2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton, CreateEditModalShell, WorkspaceVerticalSplitHandle, useWorkspaceVerticalSplitPanel, WORKSPACE_SPLIT_PANEL_KEYS } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { cn } from '../../../lib/utils';
import { storedColorAsInk } from '../../../shared/theme/colorModeTint';
import { kindColor } from './GraphCanvas';
import { NODE_KINDS_WITH_FORM } from './NodeKindForm';
import {
  NodeEditorPanel,
  NodeEditorViewHeader,
  type NodeEditorPanelHandle,
  type NodeEditorViewMode,
} from './NodeEditorPanel';
import type { DataFlowState, DataFlowStep } from '../lib/executionDataFlow';
import type { ActionCatalogEntry } from './actionCatalogUtils';
import type { NodeKind } from './nodeTemplates';
import type { WorkflowDataSourceOption, WorkflowEdgeApiOption, WorkflowModel, WorkflowNode, WorkflowSecretReference } from '../types';

const DATA_COLUMN_MIN = 220;
const DATA_COLUMN_MAX = 560;

const JsonPreviewBlock: React.FC<{ label: string; value: unknown }> = ({ label, value }) => {
  const text = value === undefined ? '—' : JSON.stringify(value, null, 2);
  return (
    <div className="flex min-w-0 flex-col gap-[2px]">
      <span className={cn('ps-1 text-xs font-semibold', TEXT_MUTED_CLASS)}>{label}</span>
      <pre dir="ltr" className={cn('max-h-full overflow-auto rounded border bg-slate-50 p-2 text-start font-mono text-xs leading-relaxed', BORDER_DEFAULT_CLASS, TEXT_DEFAULT_CLASS)}>
        {text}
      </pre>
    </div>
  );
};

const findLatestNodeStep = (steps: DataFlowStep[] | undefined, nodeKey: string): DataFlowStep | undefined => {
  if (!steps) return undefined;
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step.kind === 'NODE' && step.nodeKey === nodeKey) return step;
  }
  return undefined;
};

/** Predecessor node keys for `nodeKey` — every edge feeding directly into it, in declaration order, deduped. */
const findPredecessorNodeKeys = (model: WorkflowModel, nodeKey: string): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const edge of model.edges) {
    if (edge.toNodeKey === nodeKey && !seen.has(edge.fromNodeKey)) {
      seen.add(edge.fromNodeKey);
      result.push(edge.fromNodeKey);
    }
  }
  return result;
};

const NoLiveDataNotice: React.FC<{ text: string }> = ({ text }) => (
  <p className={cn('px-2 py-3 text-xs', TEXT_MUTED_CLASS)}>{text}</p>
);

const PredecessorOutputColumn: React.FC<{ model: WorkflowModel; nodeKey: string; dataFlowState: DataFlowState | null }> = ({ model, nodeKey, dataFlowState }) => {
  const t = useOptionalCultureT();
  const predecessorKeys = useMemo(() => findPredecessorNodeKeys(model, nodeKey), [model, nodeKey]);

  if (predecessorKeys.length === 0) {
    return <NoLiveDataNotice text={t('workflows.node.noInput')} />;
  }

  return (
    <div className="flex flex-col gap-3 p-2">
      {predecessorKeys.map((predKey) => {
        const step = findLatestNodeStep(dataFlowState?.steps, predKey);
        return (
          <div key={predKey} className="flex flex-col gap-1">
            <bdi className={cn('truncate font-mono text-xs font-semibold', TEXT_STRONG_CLASS)}>{predKey}</bdi>
            {step ? (
              <JsonPreviewBlock label={t('workflows.node.output')} value={step.produced} />
            ) : (
              <NoLiveDataNotice text={t('workflows.node.runToSee')} />
            )}
          </div>
        );
      })}
    </div>
  );
};

/**
 * Modal dialog for editing a workflow node. Opened on double-click or the node's hover properties
 * icon (`GraphCanvas.tsx`), closed explicitly — a plain single click on a node only highlights it
 * (`WorkflowEditorWorkspace`'s `selectedNodeKey`), it does not force this dialog open.
 *
 * Uses a 2-column layout: left = the immediately-preceding node's real output (from the last
 * Execute/simulation run, `dataFlowState` — empty-state if none has run yet), right = the node
 * editor. A draggable splitter lets the user resize the input column within the dialog.
 */
export const NodePropertiesFloatingPanel: React.FC<{
  open: boolean;
  onClose: () => void;
  definitionId: number;
  model: WorkflowModel;
  selectedNode: WorkflowNode | null;
  actionCatalog: ActionCatalogEntry[];
  secretReferences?: WorkflowSecretReference[];
  dataSources?: WorkflowDataSourceOption[];
  edgeApis?: WorkflowEdgeApiOption[];
  dataFlowState: DataFlowState | null;
  onModifyNode: (nodeKey: string, replacement: WorkflowNode) => Promise<void>;
  busy: boolean;
  readOnly?: boolean;
}> = ({
  open,
  onClose,
  definitionId,
  model,
  selectedNode,
  actionCatalog,
  secretReferences,
  dataSources,
  edgeApis,
  dataFlowState,
  onModifyNode,
  busy,
  readOnly = false,
}) => {
  const t = useOptionalCultureT();
  const [view, setView] = useState<NodeEditorViewMode>('form');
  const editorRef = useRef<NodeEditorPanelHandle>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const showViewToggle = selectedNode != null && NODE_KINDS_WITH_FORM.has(selectedNode.kind as NodeKind);

  const leftSplit = useWorkspaceVerticalSplitPanel({
    panelKey: WORKSPACE_SPLIT_PANEL_KEYS.workflowNodePropertiesInput,
    defaultSize: 280,
    minSize: DATA_COLUMN_MIN,
    maxSize: DATA_COLUMN_MAX,
    measure: 'leading',
    containerRef,
    side: 'start',
  });

  if (!open) {
    return null;
  }

  const title = t('workflows.node.title');
  const kindKey = selectedNode ? `workflows.nodeKind.${selectedNode.kind}` : '';
  const kindText = kindKey ? t(kindKey) : '';
  const kindLabel = kindText === kindKey ? selectedNode?.kind : kindText;

  return (
    <CreateEditModalShell
      size="maximized"
      title={(
        <span className="flex min-w-0 items-center gap-1.5">
          <Settings2
            className="h-4 w-4 shrink-0"
            style={{ color: selectedNode ? storedColorAsInk(kindColor(selectedNode.kind)) : undefined }}
            aria-hidden
          />
          <span className="truncate">{title}</span>
        </span>
      )}
      ariaLabel={title}
      subtitle={selectedNode ? (
        <span className="inline-flex min-w-0 items-center gap-2 text-xs">
          <bdi className={cn('truncate font-mono font-semibold', TEXT_STRONG_CLASS)}>{selectedNode.key}</bdi>
          <span className={TEXT_MUTED_CLASS}>{kindLabel}</span>
        </span>
      ) : undefined}
      gradient={false}
      shellClassName="flex min-h-0 flex-col overflow-hidden"
      bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !min-h-0 !p-0"
      footerClassName="!mt-0"
      onClose={onClose}
      closeOnEscape={!busy}
      showCloseButton={!busy}
      onBackdropClick={busy ? undefined : onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose} disabled={busy}>
            <X className="h-3.5 w-3.5" />
            {t(selectedNode && !readOnly ? 'actions.cancel' : 'actions.close')}
          </AppButton>
          {selectedNode ? (
            <AppButton
              intent="primary"
              size="sm"
              disabled={busy || readOnly}
              title={readOnly ? t('workflows.editor.unpublishToEdit') : undefined}
              onClick={() => { void editorRef.current?.save(); }}
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              {busy ? t('actions.saving') : t('actions.apply')}
            </AppButton>
          ) : null}
        </>
      )}
    >
      <div
        ref={containerRef}
        className={cn(
          'flex min-h-0 flex-1 flex-row overflow-hidden',
          leftSplit.isResizing && 'select-none',
        )}
      >
        <div
          className={cn('hidden min-h-0 shrink-0 flex-col overflow-y-auto border-e xl:flex', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}
          style={{ width: `${leftSplit.size}px` }}
        >
          <div className={cn('border-b px-2 py-1.5 text-xs font-semibold', BORDER_DEFAULT_CLASS, TEXT_MUTED_CLASS)}>
            {t('workflows.node.input')}
          </div>
          {selectedNode ? (
            <PredecessorOutputColumn model={model} nodeKey={selectedNode.key} dataFlowState={dataFlowState} />
          ) : null}
        </div>

        <WorkspaceVerticalSplitHandle {...leftSplit.splitHandleProps} />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {showViewToggle ? (
            <NodeEditorViewHeader
              view={view}
              onSelectForm={() => editorRef.current?.switchToForm()}
              onSelectJson={() => editorRef.current?.switchToJson()}
            />
          ) : null}
          <div className="min-h-0 flex-1 overflow-hidden">
            <NodeEditorPanel
              ref={editorRef}
              definitionId={definitionId}
              model={model}
              selectedNode={selectedNode}
              actionCatalog={actionCatalog}
              secretReferences={secretReferences}
              dataSources={dataSources}
              edgeApis={edgeApis}
              view={view}
              onViewChange={setView}
              onModifyNode={onModifyNode}
            />
          </div>
        </div>
      </div>
    </CreateEditModalShell>
  );
};
