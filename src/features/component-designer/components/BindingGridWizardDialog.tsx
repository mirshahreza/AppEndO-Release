import * as React from 'react';
import { ClipboardCheck, Columns3, Link2, Table2 } from 'lucide-react';
import type { DataSourceDefinition, DesignerAction, DesignerBindingDefinitions, DesignerDocument, DesignerNode } from '../../../domain/component-designer/types';
import {
  buildGridBindingWizardActions,
  createGridListResourceBindingDefinition,
  GRID_LIST_RESOURCE_BINDING_KEY,
  suggestGridColumnFieldMapping,
} from '../../../domain/component-designer/bindingGridEngine';
import { buildGridListRequestPreview } from '../../../domain/component-designer/bindingPayloadPreview';
import {
  buildGridColumnWizardRows,
  isActionGridColumn,
  isDefaultDesignerDataGridColumnsValue,
  parseDesignerDataGridColumns,
  wizardRowsToGridColumns,
  type GridColumnWizardRow,
} from '../../../domain/component-designer/designerDataGridColumns';
import { getNodeGridListResourceRef } from '../../../domain/component-designer/bindingGridEngine';
import { getDataSources } from '../../../domain/component-designer/bindingRegistry';
import { buildDataSourceFieldsSyncKey } from '../../../domain/component-designer/bindingResourceModel';
import { collectNodeBindingHealth } from '../../../domain/component-designer/bindingDiagnostics';
import { FormSection } from '../../../shared/ui';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { StepWizardShell } from '../../../shared/ui/StepWizardShell';
import { DesignerDialogHostContext } from '../../../shared/ui/designerDialogHostContext';
import { BindingGridColumnConfigStep } from './BindingGridColumnConfigStep';
import { BindingHealthSummary } from './BindingHealthSummary';
import { BindingRequestPreview } from './BindingRequestPreview';
import { BindingResourceQuickConnect } from './BindingResourceQuickConnect';
import {
  buildWizardSteps,
  useWizardText,
  WizardCode,
  WizardNotice,
  WizardStepError,
  useWizardOpening,
} from './bindingWizardParts';

const WIZARD_STEPS = [
  ['connect', Table2],
  ['columns', Columns3],
  ['done', ClipboardCheck],
] as const;

type BindingGridWizardDialogProps = {
  open: boolean;
  onClose: () => void;
  document: DesignerDocument;
  gridNode: DesignerNode;
  bindingDefinitions: DesignerBindingDefinitions;
  dispatch: React.Dispatch<DesignerAction>;
};

export const BindingGridWizardDialog: React.FC<BindingGridWizardDialogProps> = ({
  open,
  onClose,
  document,
  gridNode,
  bindingDefinitions,
  dispatch,
}) => {
  const { t } = useWizardText();
  const dataSourceOptions = React.useMemo(
    () => Object.values(getDataSources(bindingDefinitions)),
    [bindingDefinitions],
  );

  const [step, setStep] = React.useState(0);
  const [dataSourceId, setDataSourceId] = React.useState(() => getNodeGridListResourceRef(gridNode) ?? dataSourceOptions[0]?.id ?? '');
  const [quickEndpoint, setQuickEndpoint] = React.useState('');
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [isConnecting, setIsConnecting] = React.useState(false);
  const [columnRows, setColumnRows] = React.useState<GridColumnWizardRow[]>([]);
  const [quickConnectSession, setQuickConnectSession] = React.useState(0);

  const hasExistingListBinding = Boolean(getNodeGridListResourceRef(gridNode));
  const selectedDataSource = dataSourceId ? bindingDefinitions.dataSources[dataSourceId] : undefined;

  const columns = React.useMemo(
    () => parseDesignerDataGridColumns(gridNode.props.columns),
    [gridNode.props.columns],
  );

  const suggestedFields = React.useMemo(() => {
    if (isDefaultDesignerDataGridColumnsValue(gridNode.props.columns)) {
      return [];
    }

    return columns
      .map((column) => column.key)
      .filter((key) => !key.startsWith('__action_'));
  }, [gridNode.props.columns, columns]);

  const buildColumnRows = React.useCallback((
    source: DataSourceDefinition | undefined,
    sourceId: string,
  ): GridColumnWizardRow[] => {
    if (!source) {
      return buildGridColumnWizardRows(gridNode.props.columns, [], hasExistingListBinding);
    }

    return buildGridColumnWizardRows(
      gridNode.props.columns,
      source.fields,
      sourceId === getNodeGridListResourceRef(gridNode) && hasExistingListBinding,
    );
  }, [gridNode.props.columns, hasExistingListBinding, gridNode]);

  const initializedColumnSourceRef = React.useRef<string | null>(null);

  const columnSourceSyncKey = selectedDataSource
    ? buildDataSourceFieldsSyncKey(dataSourceId, selectedDataSource)
    : dataSourceId;

  const isOpening = useWizardOpening(open, gridNode.id);
  React.useEffect(() => {
    if (!open) {
      isOpening();
      initializedColumnSourceRef.current = null;
      return;
    }
    if (!isOpening()) {
      return;
    }

    const existingRef = getNodeGridListResourceRef(gridNode);
    const existingSource = existingRef ? bindingDefinitions.dataSources[existingRef] : undefined;
    const initialSourceId = existingRef ?? dataSourceOptions[0]?.id ?? '';

    setStep(0);
    setDataSourceId(initialSourceId);
    setQuickEndpoint(existingSource?.endpoint ?? '');
    setValidationError(null);
    setColumnRows(buildColumnRows(existingSource, initialSourceId));
    initializedColumnSourceRef.current = buildDataSourceFieldsSyncKey(initialSourceId, existingSource);
    setQuickConnectSession((current) => current + 1);
  }, [isOpening, open, gridNode, bindingDefinitions, dataSourceOptions, buildColumnRows]);

  React.useEffect(() => {
    if (!open || !selectedDataSource || !dataSourceId.trim()) {
      return;
    }

    if (initializedColumnSourceRef.current === columnSourceSyncKey) {
      return;
    }

    setColumnRows(buildColumnRows(selectedDataSource, dataSourceId));
    initializedColumnSourceRef.current = columnSourceSyncKey;
  }, [open, selectedDataSource, dataSourceId, columnSourceSyncKey, buildColumnRows]);

  const previewColumns = React.useMemo(
    () => wizardRowsToGridColumns(columnRows),
    [columnRows],
  );

  const fieldMappings = selectedDataSource
    ? previewColumns
      .filter((column) => !isActionGridColumn(column))
      .map((column) => ({
        column: column.key,
        header: column.label.trim() || column.key,
        field: suggestGridColumnFieldMapping(column.key, selectedDataSource.fields.length > 0
          ? selectedDataSource.fields
          : suggestedFields),
      }))
    : [];

  const requestPreview = dataSourceId ? buildGridListRequestPreview(dataSourceId, bindingDefinitions) : null;
  // The binding is only saved on Apply, so the health check runs on the source chosen here.
  const health = React.useMemo(() => {
    const node = document.nodes[gridNode.id];
    const pendingDocument = node && dataSourceId.trim()
      ? {
        ...document,
        nodes: {
          ...document.nodes,
          [node.id]: {
            ...node,
            binding: {
              ...node.binding,
              [GRID_LIST_RESOURCE_BINDING_KEY]: createGridListResourceBindingDefinition(dataSourceId),
            },
          },
        },
      }
      : document;
    return collectNodeBindingHealth(pendingDocument, bindingDefinitions, gridNode.id);
  }, [bindingDefinitions, dataSourceId, document, gridNode.id]);

  const validateStep = (stepIndex: number): boolean => {
    if (stepIndex === 0 && !dataSourceId.trim()) {
      setValidationError(t('designer.binding.formWizard.validation.connectFirst'));
      return false;
    }

    if (stepIndex === 1) {
      const enabledDataColumns = columnRows.filter((row) => row.enabled && !row.isAction);
      if (enabledDataColumns.length === 0) {
        setValidationError(t('designer.binding.gridWizard.validation.enableColumn'));
        return false;
      }
    }

    setValidationError(null);
    return true;
  };

  const upsertDataSource = (dataSource: DataSourceDefinition) => {
    dispatch({
      type: 'set-data-source',
      dataSourceId: dataSource.id,
      dataSource,
    });
    setDataSourceId(dataSource.id);
    setColumnRows(buildColumnRows(dataSource, dataSource.id));
    initializedColumnSourceRef.current = buildDataSourceFieldsSyncKey(dataSource.id, dataSource);
  };

  const handleApply = () => {
    if (!dataSourceId.trim()) {
      setValidationError(t('designer.binding.formWizard.validation.connectFirst'));
      setStep(0);
      return;
    }

    const resolvedSource = bindingDefinitions.dataSources[dataSourceId];
    if (!resolvedSource) {
      setValidationError(t('designer.binding.formWizard.validation.connectFirst'));
      setStep(0);
      return;
    }

    const nextColumns = wizardRowsToGridColumns(columnRows);
    if (nextColumns.filter((column) => !isActionGridColumn(column)).length === 0) {
      setValidationError(t('designer.binding.gridWizard.validation.enableColumn'));
      setStep(1);
      return;
    }

    for (const action of buildGridBindingWizardActions(gridNode, resolvedSource, { columns: nextColumns })) {
      dispatch(action);
    }

    onClose();
  };

  if (!open) {
    return null;
  }

  return (
    <DesignerDialogHostContext.Provider value>
      <StepWizardShell
      size="4xl"
      title={t('designer.binding.gridWizard.title')}
      titleIcon={Table2}
      subtitle={t('designer.binding.gridWizard.subtitle')}
      steps={buildWizardSteps(t, 'designer.binding.gridWizard', WIZARD_STEPS)}
      isBusy={isConnecting}
      step={step}
      onStepChange={(next) => {
        setValidationError(null);
        setStep(next);
      }}
      onClose={onClose}
      onBackdropClick={onClose}
      onNext={() => validateStep(step)}
      finalStepAction={{
        label: t('designer.binding.formWizard.finalAction'),
        icon: <Link2 className="h-3.5 w-3.5" aria-hidden />,
        onClick: handleApply,
        disabled: !dataSourceId.trim(),
      }}
    >
      <WizardStepError message={validationError} />

      {step === 0 ? (
        <BindingResourceQuickConnect
          key={quickConnectSession}
          bindingDefinitions={bindingDefinitions}
          dataSourceId={dataSourceId}
          quickEndpoint={quickEndpoint}
          suggestedFields={suggestedFields}
          defaultMethod="GET"
          methodFilter={['GET']}
          fieldSource="response"
          onBusyChange={setIsConnecting}
          onDataSourceIdChange={setDataSourceId}
          onQuickEndpointChange={setQuickEndpoint}
          onCreateResource={upsertDataSource}
        />
      ) : null}

      {step === 1 ? (
        <BindingGridColumnConfigStep
          rows={columnRows}
          onRowsChange={setColumnRows}
        />
      ) : null}

      {step === 2 ? (
        <div className="flex flex-col gap-3">
          {fieldMappings.length > 0 ? (
            <FormSection title={t('designer.binding.gridWizard.columnsFromApi')}>
              <p className={`ps-[4px] text-sm ${TEXT_SECONDARY_CLASS}`}>
                {t('designer.binding.gridWizard.columnsFromApiHint')}
              </p>
              <ul className={`space-y-1 ps-[4px] text-sm ${TEXT_DEFAULT_CLASS}`}>
                {fieldMappings.map((entry) => (
                  <li key={entry.column} className="flex flex-wrap items-baseline gap-x-2">
                    <bdi>{entry.header}</bdi>
                    <WizardCode className={TEXT_MUTED_CLASS}>{entry.field || entry.column}</WizardCode>
                  </li>
                ))}
              </ul>
            </FormSection>
          ) : (
            <WizardNotice tone="warning">{t('designer.binding.gridWizard.noColumnsSelected')}</WizardNotice>
          )}

          {requestPreview ? (
            <BindingRequestPreview
              summary={{
                method: requestPreview.method,
                endpoint: requestPreview.endpoint,
                bodyEntries: [],
                onSuccess: t('designer.bindingRepeater.onSuccessRowsFromList'),
              }}
            />
          ) : null}

          <BindingHealthSummary summary={health} />
        </div>
      ) : null}
      </StepWizardShell>
    </DesignerDialogHostContext.Provider>
  );
};
