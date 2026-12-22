import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import { Braces, FormInput } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { cn } from '../../../lib/utils';
import { UiSegmentedControl } from '../../../shared/ui';
import { MonacoEditorPanel } from '../../../shared/ui/MonacoEditorPanel';
import type { WorkflowDataSourceOption, WorkflowEdgeApiOption, WorkflowModel, WorkflowNode, WorkflowSecretReference } from '../types';
import { NodeKindForm, NODE_KINDS_WITH_FORM } from './NodeKindForm';
import { buildOutputFieldPathsIndex, type ActionCatalogEntry } from './actionCatalogUtils';
import { TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';

export type NodeEditorViewMode = 'form' | 'json';

const NODE_JSON_MONACO_OPTIONS = {
  fontSize: 12,
  fontFamily: '"JetBrains Mono", "Fira Code", monospace',
  minimap: { enabled: false },
  lineNumbers: 'on',
  scrollBeyondLastLine: false,
  automaticLayout: true,
  tabSize: 2,
  padding: { top: 8, bottom: 8 },
  wordWrap: 'on',
  domReadOnly: false,
  readOnly: false,
  glyphMargin: false,
  folding: true,
  lineDecorationsWidth: 4,
  renderLineHighlight: 'line',
} as const;

export type NodeEditorPanelHandle = {
  switchToForm: () => void;
  switchToJson: () => void;
  save: () => Promise<void>;
};

export const NodeEditorViewHeader: React.FC<{
  view: NodeEditorViewMode;
  onSelectForm: () => void;
  onSelectJson: () => void;
}> = ({ view, onSelectForm, onSelectJson }) => {
  const t = useOptionalCultureT();
  return (
    <div className="flex w-full bg-surface-shell px-2 py-1.5">
      <UiSegmentedControl
        ariaLabel={t('workflows.form.viewAria')}
        visualMode="icon-label"
        width="equal"
        className="w-full"
        items={[
          { id: 'form', label: t('workflows.form.viewForm'), icon: FormInput },
          { id: 'json', label: 'JSON', icon: Braces },
        ]}
        selectedKey={view}
        onSelectionChange={(key) => (key === 'json' ? onSelectJson() : onSelectForm())}
      />
    </div>
  );
};

/**
 * Node properties surface — rendered inside `NodePropertiesFloatingPanel`'s modal dialog (opened
 * on double-click / hover-properties-icon from `GraphCanvas`). A bespoke field-level form for the 10
 * kinds that carry at least one author-facing field (see `NodeKindForm.tsx`; PARALLEL_SPLIT is the
 * only kind with nothing to form) + a raw-JSON fallback (toggle "Form" / "JSON"). New nodes live in
 * `WorkflowPalette`; new edges are created via drag-to-connect (`EdgeSelectorPopover`). Every save
 * round-trips through `applyDraftOperations` (MODIFY_NODE), which re-validates the canonical AWM
 * schema.
 */
export const NodeEditorPanel = forwardRef<NodeEditorPanelHandle, {
  definitionId: number;
  model: WorkflowModel;
  selectedNode: WorkflowNode | null;
  actionCatalog: ActionCatalogEntry[];
  secretReferences?: WorkflowSecretReference[];
  dataSources?: WorkflowDataSourceOption[];
  edgeApis?: WorkflowEdgeApiOption[];
  view: NodeEditorViewMode;
  onViewChange: (view: NodeEditorViewMode) => void;
  onModifyNode: (nodeKey: string, replacement: WorkflowNode) => Promise<void>;
}>(({ definitionId, model, selectedNode, actionCatalog, secretReferences, dataSources, edgeApis, view, onViewChange, onModifyNode }, ref) => {
  const t = useOptionalCultureT();
  const [draftNode, setDraftNode] = useState<WorkflowNode | null>(null);
  const [nodeJson, setNodeJson] = useState('');
  const [error, setError] = useState<string | null>(null);

  const outputFieldPathsIndex = useMemo(() => buildOutputFieldPathsIndex(model, actionCatalog), [model, actionCatalog]);
  const getOutputFieldPaths = useCallback((nodeKey: string) => outputFieldPathsIndex[nodeKey] ?? [], [outputFieldPathsIndex]);
  const getOutputFieldNames = useCallback((nodeKey: string) => (outputFieldPathsIndex[nodeKey] ?? []).filter((segments) => segments.length === 1).map((segments) => segments[0]!), [outputFieldPathsIndex]);

  useEffect(() => {
    setDraftNode(selectedNode);
    setNodeJson(selectedNode ? JSON.stringify(selectedNode, null, 2) : '');
    onViewChange(selectedNode && NODE_KINDS_WITH_FORM.has(selectedNode.kind) ? 'form' : 'json');
    setError(null);
  }, [onViewChange, selectedNode]);

  const switchToJson = useCallback(() => {
    if (draftNode) setNodeJson(JSON.stringify(draftNode, null, 2));
    onViewChange('json');
  }, [draftNode, onViewChange]);

  const switchToForm = useCallback(() => {
    try {
      if (view === 'json') setDraftNode(JSON.parse(nodeJson) as WorkflowNode);
      setError(null);
      onViewChange('form');
    } catch {
      setError(t('workflows.node.invalidJson'));
    }
  }, [nodeJson, onViewChange, t, view]);

  const saveNode = useCallback(async () => {
    if (!selectedNode) return;
    let parsed: WorkflowNode | null;
    try {
      parsed = view === 'json' ? (JSON.parse(nodeJson) as WorkflowNode) : draftNode;
    } catch {
      setError(t('workflows.node.invalidJson'));
      return;
    }
    if (!parsed) return;
    try {
      if (parsed.key !== selectedNode.key) {
        setError(t('workflows.node.keyLocked'));
        return;
      }
      setError(null);
      await onModifyNode(selectedNode.key, parsed);
    } catch (saveError) {
      setError(formatDeleteErrorMessage(saveError, t, 'workflows.node.saveFailed'));
    }
  }, [draftNode, nodeJson, onModifyNode, selectedNode, t, view]);

  useImperativeHandle(ref, () => ({ switchToForm, switchToJson, save: saveNode }), [switchToForm, switchToJson, saveNode]);

  return (
    <div
      className={cn(
        'flex h-full min-h-0 flex-col text-sm',
        view === 'form' ? 'overflow-y-auto p-3' : 'overflow-hidden',
      )}
    >
      {selectedNode && draftNode ? (
        view === 'form' ? (
          <div className="flex flex-col gap-2">
            <NodeKindForm node={draftNode} model={model} definitionId={definitionId} actionCatalog={actionCatalog} onChange={setDraftNode} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} secretReferences={secretReferences} dataSources={dataSources} edgeApis={edgeApis} />
            {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {error ? (
              <p role="alert" className="shrink-0 px-3 py-1.5 text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p>
            ) : null}
            <div className="min-h-0 flex-1 overflow-hidden" data-floating-panel-drag-exclude>
              <MonacoEditorPanel
                documentKey={`workflow-node-json-${definitionId}-${selectedNode.key}`}
                defaultLanguage="json"
                language="json"
                value={nodeJson}
                onChange={(next) => setNodeJson(next ?? '')}
                options={NODE_JSON_MONACO_OPTIONS}
              />
            </div>
          </div>
        )
      ) : (
        <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('workflows.form.pickNode')}</p>
      )}
    </div>
  );
});

NodeEditorPanel.displayName = 'NodeEditorPanel';
