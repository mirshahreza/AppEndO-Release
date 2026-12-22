import * as React from 'react';
import { ClipboardCheck, Columns3, Filter, LayoutDashboard, Link2 } from 'lucide-react';
import type { DataSourceDefinition, DesignerAction, DesignerBindingDefinitions, DesignerDocument, DesignerNode } from '../../../domain/component-designer/types';
import {
  buildDefaultVizFieldMapping,
  parseDesignerVizFieldMapping,
  resolveVizWidgetKindFromPaletteId,
  type DesignerVizFieldMapping,
} from '../../../domain/component-designer/visualizationDataTransform';
import {
  buildVizBindingWizardActions,
  getNodeVizDataResourceRef,
  resolveVizWidgetKindForNode,
} from '../../../domain/component-designer/bindingVizEngine';
import {
  buildDefaultChartToolbarConfig,
  parseDesignerChartToolbarConfig,
  type DesignerChartToolbarConfig,
} from '../../../domain/component-designer/designerChartToolbarConfig';
import { getDataSources } from '../../../domain/component-designer/bindingRegistry';
import { buildDataSourceFieldsSyncKey } from '../../../domain/component-designer/bindingResourceModel';
import { collectNodeBindingHealth } from '../../../domain/component-designer/bindingDiagnostics';
import { FormSection } from '../../../shared/ui';
import { StepWizardShell } from '../../../shared/ui/StepWizardShell';
import { DesignerDialogHostContext } from '../../../shared/ui/designerDialogHostContext';
import { BindingChartFilterConfigStep } from './BindingChartFilterConfigStep';
import { BindingHealthSummary } from './BindingHealthSummary';
import { BindingResourceQuickConnect } from './BindingResourceQuickConnect';
import {
  buildWizardSteps,
  useWizardText,
  WizardFacts,
  WizardNoResource,
  WizardStepError,
  useWizardOpening,
} from './bindingWizardParts';
import { BindingVizFieldMappingStep } from './BindingVizFieldMappingStep';

const WIZARD_STEPS = [
  ['connect', LayoutDashboard],
  ['mapFields', Columns3],
  ['filters', Filter],
  ['done', ClipboardCheck],
] as const;

type BindingVizWizardDialogProps = {
  open: boolean;
  onClose: () => void;
  document: DesignerDocument;
  vizNode: DesignerNode;
  bindingDefinitions: DesignerBindingDefinitions;
  dispatch: React.Dispatch<DesignerAction>;
};

export const BindingVizWizardDialog: React.FC<BindingVizWizardDialogProps> = ({
  open,
  onClose,
  document,
  vizNode,
  bindingDefinitions,
  dispatch,
}) => {
  const { t, text } = useWizardText();
  const widgetKind = resolveVizWidgetKindForNode(vizNode);
  const dataSourceOptions = React.useMemo(
    () => Object.values(getDataSources(bindingDefinitions)),
    [bindingDefinitions],
  );

  const [step, setStep] = React.useState(0);
  const searchPlaceholder = t('designer.binding.chartFilters.searchPlaceholder');
  const [dataSourceId, setDataSourceId] = React.useState(() => getNodeVizDataResourceRef(vizNode) ?? dataSourceOptions[0]?.id ?? '');
  const [quickEndpoint, setQuickEndpoint] = React.useState('');
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [isConnecting, setIsConnecting] = React.useState(false);
  const [fieldMapping, setFieldMapping] = React.useState<DesignerVizFieldMapping>(() =>
    parseDesignerVizFieldMapping(vizNode.props.vizFieldMapping)
    ?? buildDefaultVizFieldMapping(widgetKind ?? 'tree', []),
  );
  const [toolbarConfig, setToolbarConfig] = React.useState<DesignerChartToolbarConfig>(() =>
    parseDesignerChartToolbarConfig(vizNode.props.vizToolbarConfig).enabled === true
      ? parseDesignerChartToolbarConfig(vizNode.props.vizToolbarConfig)
      : buildDefaultChartToolbarConfig(vizNode.id, searchPlaceholder),
  );

  const selectedDataSource = dataSourceId ? bindingDefinitions.dataSources[dataSourceId] : undefined;

  const isOpening = useWizardOpening(open, vizNode.id);
  React.useEffect(() => {
    if (!isOpening() || !widgetKind) {
      return;
    }
    const initialSourceId = getNodeVizDataResourceRef(vizNode) ?? dataSourceOptions[0]?.id ?? '';
    setDataSourceId(initialSourceId);
    setStep(0);
    setValidationError(null);
    setFieldMapping(
      parseDesignerVizFieldMapping(vizNode.props.vizFieldMapping)
      ?? buildDefaultVizFieldMapping(widgetKind, dataSourceOptions.find((source) => source.id === initialSourceId)?.fields ?? []),
    );
    setToolbarConfig(
      parseDesignerChartToolbarConfig(vizNode.props.vizToolbarConfig).enabled === true
        ? parseDesignerChartToolbarConfig(vizNode.props.vizToolbarConfig)
        : buildDefaultChartToolbarConfig(vizNode.id, searchPlaceholder),
    );
  }, [dataSourceOptions, isOpening, searchPlaceholder, vizNode, widgetKind]);

  React.useEffect(() => {
    if (!open || !selectedDataSource || !widgetKind) {
      return;
    }
    if (dataSourceId !== getNodeVizDataResourceRef(vizNode)) {
      setFieldMapping(buildDefaultVizFieldMapping(widgetKind, selectedDataSource.fields));
    }
  }, [dataSourceId, open, selectedDataSource, vizNode, widgetKind]);

  const health = React.useMemo(
    () => collectNodeBindingHealth(document, bindingDefinitions, vizNode.id),
    [bindingDefinitions, document, vizNode.id],
  );

  const validateStep = (stepIndex: number): boolean => {
    if (stepIndex === 0 && !dataSourceId.trim()) {
      setValidationError(t('designer.binding.formWizard.validation.connectFirst'));
      return false;
    }
    setValidationError(null);
    return true;
  };

  const upsertDataSource = (dataSource: DataSourceDefinition) => {
    dispatch({ type: 'set-data-source', dataSourceId: dataSource.id, dataSource });
    setDataSourceId(dataSource.id);
    if (widgetKind) {
      setFieldMapping(buildDefaultVizFieldMapping(widgetKind, dataSource.fields));
    }
  };

  const handleApply = () => {
    const resolvedSource = bindingDefinitions.dataSources[dataSourceId];
    if (!resolvedSource) {
      setValidationError(t('designer.binding.formWizard.validation.connectFirst'));
      setStep(0);
      return;
    }

    for (const action of buildVizBindingWizardActions(vizNode, resolvedSource, { fieldMapping, toolbarConfig })) {
      dispatch(action);
    }
    onClose();
  };

  if (!open || !widgetKind) {
    return null;
  }

  const widgetLabel = t(`designer.binding.vizMapping.${widgetKind}.target`);

  return (
    <DesignerDialogHostContext.Provider value>
      <StepWizardShell
        size="4xl"
        title={t('designer.bindingViz.title')}
        titleIcon={LayoutDashboard}
        subtitle={text('designer.bindingViz.subtitle', { widget: widgetLabel })}
        steps={buildWizardSteps(t, 'designer.bindingViz', WIZARD_STEPS)}
        isBusy={isConnecting}
        step={step}
        onStepChange={(next) => { setValidationError(null); setStep(next); }}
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
              bindingDefinitions={bindingDefinitions}
              dataSourceId={dataSourceId}
              quickEndpoint={quickEndpoint}
              onDataSourceIdChange={setDataSourceId}
              onQuickEndpointChange={setQuickEndpoint}
              onCreateResource={upsertDataSource}
              defaultMethod="GET"
              methodFilter={['GET']}
              fieldSource="response"
              onBusyChange={setIsConnecting}
            />
        ) : null}

        {step === 1 ? (
          selectedDataSource ? (
            <BindingVizFieldMappingStep
              widgetKind={widgetKind}
              availableFields={selectedDataSource.fields}
              mapping={fieldMapping}
              onChange={setFieldMapping}
              document={document}
              bindingDefinitions={bindingDefinitions}
            />
          ) : <WizardNoResource />
        ) : null}

        {step === 2 ? (
          <BindingChartFilterConfigStep
            nodeId={vizNode.id}
            config={toolbarConfig}
            onChange={setToolbarConfig}
            availableFields={selectedDataSource?.fields ?? []}
          />
        ) : null}

        {step === 3 ? (
          <div className="space-y-3">
            <BindingHealthSummary summary={health} />
            <FormSection title={t('designer.binding.wizard.summary')}>
              <WizardFacts
                facts={[
                  { label: t('designer.binding.wizard.widget'), value: widgetLabel },
                  {
                    label: t('designer.binding.wizard.resource'),
                    value: <bdi>{(selectedDataSource?.name ?? dataSourceId) || t('designer.binding.connect.notSet')}</bdi>,
                  },
                  {
                    label: t('designer.binding.chartFilters.runtimeFilters'),
                    value: t(toolbarConfig.runtimeEnabled
                      ? 'designer.binding.wizard.filtersOn'
                      : 'designer.binding.wizard.filtersOff'),
                  },
                ]}
              />
            </FormSection>
          </div>
        ) : null}
      </StepWizardShell>
    </DesignerDialogHostContext.Provider>
  );
};
