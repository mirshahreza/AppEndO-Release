import * as React from 'react';
import { ClipboardCheck, Eye, Link2, PanelTop } from 'lucide-react';
import type { DataSourceDefinition, DesignerAction, DesignerBindingDefinitions, DesignerDocument, DesignerNode } from '../../../domain/component-designer/types';
import {
  buildGridDetailWizardActions,
  findFormRegionInside,
  gridNodeHasListBinding,
  listDesignerModalNodes,
  parseGridDetailFlowConfig,
  resolveDetailLoadEndpoint,
  suggestGridDetailPrimaryKeyField,
  validateDetailDataSourceForGridFlow,
  type GridDetailWizardConfig,
} from '../../../domain/component-designer/bindingGridDetailEngine';
import { getNodeGridListResourceRef } from '../../../domain/component-designer/bindingGridEngine';
import { getDataSources } from '../../../domain/component-designer/bindingRegistry';
import { buildDataSourceFromEndpoint } from '../../../domain/component-designer/bindingResourceModel';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { StepWizardShell } from '../../../shared/ui/StepWizardShell';
import { DesignerDialogHostContext } from '../../../shared/ui/designerDialogHostContext';
import { FormField, FormSection, UiInput, UiSelect } from '../../../shared/ui';
import { BindingResourceQuickConnect } from './BindingResourceQuickConnect';
import {
  buildWizardSteps,
  fillWizardTemplate,
  useWizardText,
  WizardCode,
  WizardFacts,
  WizardNotice,
  WizardStepError,
  useWizardOpening,
} from './bindingWizardParts';

const WIZARD_STEPS = [
  ['detailApi', Link2],
  ['modal', PanelTop],
  ['done', ClipboardCheck],
] as const;

type BindingGridDetailWizardDialogProps = {
  open: boolean;
  onClose: () => void;
  document: DesignerDocument;
  gridNode: DesignerNode;
  bindingDefinitions: DesignerBindingDefinitions;
  dispatch: React.Dispatch<DesignerAction>;
};

const defaultDetailColumns = (dataSource: DataSourceDefinition | undefined): string[] => {
  if (!dataSource) {
    return ['title'];
  }

  const preferred = ['topic_label', 'title', 'note', 'created_by_username', 'created_at'];
  const available = preferred.filter((field) => dataSource.fields.includes(field));
  if (available.length > 0) {
    return available;
  }

  return dataSource.fields.filter((field) => field !== 'id').slice(0, 4);
};

export const BindingGridDetailWizardDialog: React.FC<BindingGridDetailWizardDialogProps> = ({
  open,
  onClose,
  document,
  gridNode,
  bindingDefinitions,
  dispatch,
}) => {
  const { t, text } = useWizardText();
  const defaultActionLabel = t('designer.binding.gridDetail.defaultActionLabel');
  const listRef = getNodeGridListResourceRef(gridNode);
  const listDataSource = listRef ? bindingDefinitions.dataSources[listRef] : undefined;
  const existingFlow = parseGridDetailFlowConfig(gridNode);
  const modalNodes = React.useMemo(() => listDesignerModalNodes(document), [document]);

  const [step, setStep] = React.useState(0);
  const [detailDataSourceId, setDetailDataSourceId] = React.useState(
    () => existingFlow?.detailDataSourceRef ?? '',
  );
  const [quickEndpoint, setQuickEndpoint] = React.useState('');
  const [detailModalNodeId, setDetailModalNodeId] = React.useState(
    () => existingFlow?.detailModalNodeId ?? modalNodes[0]?.id ?? '',
  );
  const [detailRegionNodeId, setDetailRegionNodeId] = React.useState(
    () => existingFlow?.detailRegionNodeId ?? '',
  );
  const [primaryKeyField, setPrimaryKeyField] = React.useState(
    () => existingFlow?.primaryKeyField ?? suggestGridDetailPrimaryKeyField(listDataSource, undefined),
  );
  const [rowActionLabel, setRowActionLabel] = React.useState(
    () => existingFlow?.rowActionLabel || defaultActionLabel,
  );
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [isConnecting, setIsConnecting] = React.useState(false);

  const detailDataSource = detailDataSourceId
    ? bindingDefinitions.dataSources[detailDataSourceId]
    : undefined;

  const isOpening = useWizardOpening(open, gridNode.id);
  React.useEffect(() => {
    if (!isOpening()) {
      return;
    }

    const flow = parseGridDetailFlowConfig(gridNode);
    const modals = listDesignerModalNodes(document);
    setStep(0);
    setDetailDataSourceId(flow?.detailDataSourceRef ?? '');
    setQuickEndpoint(flow ? bindingDefinitions.dataSources[flow.detailDataSourceRef]?.endpoint ?? '' : '');
    setDetailModalNodeId(flow?.detailModalNodeId ?? modals[0]?.id ?? '');
    setDetailRegionNodeId(flow?.detailRegionNodeId ?? '');
    setPrimaryKeyField(flow?.primaryKeyField ?? suggestGridDetailPrimaryKeyField(listDataSource, undefined));
    setRowActionLabel(flow?.rowActionLabel || defaultActionLabel);
    setValidationError(null);
  }, [isOpening, gridNode, document, bindingDefinitions, listDataSource, defaultActionLabel]);

  React.useEffect(() => {
    if (!detailModalNodeId) {
      return;
    }

    const existingRegion = findFormRegionInside(document, detailModalNodeId);
    if (existingRegion) {
      setDetailRegionNodeId(existingRegion);
    }
  }, [detailModalNodeId, document]);

  const validateStep = (stepIndex: number): boolean => {
    if (stepIndex === 0) {
      if (!gridNodeHasListBinding(gridNode)) {
        setValidationError(t('designer.binding.gridDetail.validation.listFirst'));
        return false;
      }
      if (!detailDataSourceId.trim()) {
        setValidationError(t('designer.binding.gridDetail.validation.connectDetail'));
        return false;
      }
      // The engine's own message is English; the only case left here is a path without an id.
      if (validateDetailDataSourceForGridFlow(detailDataSource)) {
        setValidationError(t(detailDataSource
          ? 'designer.binding.gridDetail.validation.needsId'
          : 'designer.binding.gridDetail.validation.connectDetail'));
        return false;
      }
    }

    if (stepIndex === 1) {
      if (!detailModalNodeId.trim()) {
        setValidationError(t('designer.binding.gridDetail.validation.modal'));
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
    setDetailDataSourceId(dataSource.id);
    setPrimaryKeyField(suggestGridDetailPrimaryKeyField(listDataSource, dataSource));
  };

  const handleApply = () => {
    if (!validateStep(0) || !validateStep(1)) {
      return;
    }

    const source = bindingDefinitions.dataSources[detailDataSourceId]
      ?? buildDataSourceFromEndpoint(quickEndpoint, { existingId: detailDataSourceId });

    const config: GridDetailWizardConfig = {
      gridNodeId: gridNode.id,
      detailDataSourceId,
      detailDataSource: source,
      detailModalNodeId,
      detailRegionNodeId,
      primaryKeyField: primaryKeyField.trim() || 'id',
      rowActionLabel: rowActionLabel.trim() || defaultActionLabel,
      detailDisplayColumns: defaultDetailColumns(source),
    };

    for (const action of buildGridDetailWizardActions(document, bindingDefinitions, config)) {
      dispatch(action as DesignerAction);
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
        title={t('designer.binding.gridDetail.title')}
        titleIcon={Eye}
        subtitle={t('designer.binding.gridDetail.subtitle')}
        steps={buildWizardSteps(t, 'designer.binding.gridDetail', WIZARD_STEPS)}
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
          label: t('designer.binding.gridDetail.finalAction'),
          icon: <Link2 className="h-3.5 w-3.5" aria-hidden />,
          onClick: handleApply,
          disabled: !detailDataSourceId.trim() || !detailModalNodeId.trim(),
        }}
      >
        <WizardStepError message={validationError} />

        {step === 0 ? (
          <div className="flex flex-col gap-3">
            <WizardFacts
              facts={[{
                label: t('designer.binding.gridDetail.gridList'),
                value: listDataSource?.endpoint
                  ? <WizardCode>{listDataSource.endpoint}</WizardCode>
                  : t('designer.binding.gridDetail.notConnected'),
              }]}
            />

            <BindingResourceQuickConnect
              bindingDefinitions={bindingDefinitions}
              dataSourceId={detailDataSourceId}
              quickEndpoint={quickEndpoint}
              suggestedFields={defaultDetailColumns(detailDataSource)}
              defaultMethod="GET"
              methodFilter={['GET']}
              fieldSource="response"
              onBusyChange={setIsConnecting}
              onDataSourceIdChange={(value) => {
                setDetailDataSourceId(value);
                const nextSource = getDataSources(bindingDefinitions)[value];
                setPrimaryKeyField(suggestGridDetailPrimaryKeyField(listDataSource, nextSource));
              }}
              onQuickEndpointChange={setQuickEndpoint}
              onCreateResource={upsertDataSource}
            />

            <FormField
              label={t('designer.binding.gridDetail.primaryKey')}
              hint={t('designer.binding.gridDetail.primaryKeyHint')}
            >
              <UiInput
                size="sm"
                value={primaryKeyField}
                onChange={(event) => setPrimaryKeyField(event.target.value)}
                ariaLabel={t('designer.binding.gridDetail.primaryKey')}
                autoDir={false}
                dir="ltr"
              />
            </FormField>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="flex flex-col gap-3">
            {modalNodes.length === 0 ? (
              <WizardNotice tone="warning">{t('designer.binding.gridDetail.noModal')}</WizardNotice>
            ) : (
              <FormField label={t('designer.binding.gridDetail.modalComponent')}>
                <UiSelect
                  size="sm"
                  value={detailModalNodeId}
                  onChange={(event) => setDetailModalNodeId(event.target.value)}
                  ariaLabel={t('designer.binding.gridDetail.modalComponent')}
                >
                  {modalNodes.map((modal) => (
                    <option key={modal.id} value={modal.id}>
                      {typeof modal.props.title === 'string' && modal.props.title.trim()
                        ? modal.props.title
                        : modal.id}
                    </option>
                  ))}
                </UiSelect>
              </FormField>
            )}

            <FormField label={t('designer.binding.gridDetail.actionLabel')}>
              <UiInput
                size="sm"
                value={rowActionLabel}
                onChange={(event) => setRowActionLabel(event.target.value)}
                ariaLabel={t('designer.binding.gridDetail.actionLabel')}
              />
            </FormField>

            {modalNodes.length > 0 ? (
              <p className={`ps-[4px] text-xs ${TEXT_MUTED_CLASS}`}>
                {detailRegionNodeId
                  ? fillWizardTemplate(t('designer.binding.gridDetail.usesForm'), {
                    id: <WizardCode>{detailRegionNodeId}</WizardCode>,
                  })
                  : t('designer.binding.gridDetail.createsForm')}
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex flex-col gap-3">
            <FormSection title={t('designer.binding.gridDetail.whatHappens')}>
              <ul className={`list-disc space-y-1 ps-6 text-sm ${TEXT_DEFAULT_CLASS}`}>
                <li>{text('designer.binding.gridDetail.effect.column', { name: rowActionLabel })}</li>
                <li>
                  {fillWizardTemplate(t('designer.binding.gridDetail.effect.select'), {
                    target: <WizardCode>selection.id</WizardCode>,
                    field: <WizardCode>{primaryKeyField}</WizardCode>,
                  })}
                </li>
                <li>
                  {fillWizardTemplate(t('designer.binding.gridDetail.effect.load'), {
                    endpoint: <WizardCode>{resolveDetailLoadEndpoint(detailDataSource) || detailDataSource?.endpoint}</WizardCode>,
                  })}
                </li>
              </ul>
            </FormSection>
          </div>
        ) : null}
      </StepWizardShell>
    </DesignerDialogHostContext.Provider>
  );
};
