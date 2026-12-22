import * as React from 'react';
import { BarChart3, ClipboardCheck, Columns3, Filter, Link2, Plus, Trash2 } from 'lucide-react';
import type { DataSourceDefinition, DesignerAction, DesignerBindingDefinitions, DesignerDocument, DesignerNode } from '../../../domain/component-designer/types';
import {
  buildChartBindingWizardActions,
  buildDefaultChartFieldMapping,
  chartMappingCategoryField,
  chartMappingToSeriesView,
  getNodeChartDataResourceRef,
  parseDesignerChartFieldMapping,
  resolveChartMappingTypeFromNode,
  resolveNodeChartDataSourceEntries,
  type DesignerChartFieldMapping,
} from '../../../domain/component-designer/bindingChartEngine';
import {
  buildDefaultChartToolbarConfig,
  parseDesignerChartToolbarConfig,
  type DesignerChartToolbarConfig,
} from '../../../domain/component-designer/designerChartToolbarConfig';
import { getDataSources } from '../../../domain/component-designer/bindingRegistry';
import { buildDataSourceFieldsSyncKey } from '../../../domain/component-designer/bindingResourceModel';
import { collectNodeBindingHealth } from '../../../domain/component-designer/bindingDiagnostics';
import { AppButton } from '../../../shared/ui/AppButton';
import { FormSection } from '../../../shared/ui';
import { TEXT_DEFAULT_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { StepWizardShell } from '../../../shared/ui/StepWizardShell';
import { DesignerDialogHostContext } from '../../../shared/ui/designerDialogHostContext';
import { BindingChartFieldMappingStep } from './BindingChartFieldMappingStep';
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

const WIZARD_STEPS = [
  ['connect', BarChart3],
  ['mapFields', Columns3],
  ['filters', Filter],
  ['done', ClipboardCheck],
] as const;

type WizardDataSourceState = {
  dataSourceId: string;
  fieldMapping: DesignerChartFieldMapping;
};

type BindingChartWizardDialogProps = {
  open: boolean;
  onClose: () => void;
  document: DesignerDocument;
  chartNode: DesignerNode;
  bindingDefinitions: DesignerBindingDefinitions;
  dispatch: React.Dispatch<DesignerAction>;
};

const mappingHasRequiredFields = (mapping: DesignerChartFieldMapping): boolean => {
  switch (mapping.chartType) {
    case 'bar':
    case 'line':
      return mapping.valueFields.length > 0 && mapping.categoryField.trim().length > 0;
    case 'pie':
    case 'donut':
    case 'gauge':
      return mapping.labelField.trim().length > 0 && mapping.valueField.trim().length > 0;
    case 'sparkline':
      return mapping.valueField.trim().length > 0;
  }
};

const summarizeMapping = (
  mapping: DesignerChartFieldMapping,
  t: (key: string) => string,
): { category: string; series: string[] } => {
  const series = chartMappingToSeriesView(mapping)
    .map((entry) => (
      `${entry.label ?? entry.apiField} ← ${entry.apiField}${entry.aggregation && entry.aggregation !== 'none' ? ` (${t(`designer.binding.chartMapping.aggregation.${entry.aggregation}`)})` : ''}`
    ));
  return {
    category: chartMappingCategoryField(mapping),
    series: series.length > 0 ? series : [t('designer.binding.wizard.none')],
  };
};

const SeriesLines: React.FC<{ lines: readonly string[] }> = ({ lines }) => (
  <ul className="space-y-0.5">
    {lines.map((line, index) => <li key={index}><bdi>{line}</bdi></li>)}
  </ul>
);

const buildInitialDataSources = (
  chartNode: DesignerNode,
  bindingDefinitions: DesignerBindingDefinitions,
  dataSourceOptions: DataSourceDefinition[],
  chartType: ReturnType<typeof resolveChartMappingTypeFromNode>,
): WizardDataSourceState[] => {
  const existingEntries = resolveNodeChartDataSourceEntries(chartNode, { chartTypeHint: chartType });
  if (existingEntries.length > 0) {
    return existingEntries.map((entry) => ({
      dataSourceId: entry.dataSourceRef,
      fieldMapping: entry.fieldMapping,
    }));
  }

  const fallbackId = getNodeChartDataResourceRef(chartNode) ?? dataSourceOptions[0]?.id ?? '';
  const fallbackSource = fallbackId ? bindingDefinitions.dataSources[fallbackId] : undefined;
  return [{
    dataSourceId: fallbackId,
    fieldMapping: parseDesignerChartFieldMapping(chartNode.props.chartFieldMapping, { chartTypeHint: chartType })
      ?? buildDefaultChartFieldMapping(fallbackSource?.fields ?? [], chartType),
  }];
};

export const BindingChartWizardDialog: React.FC<BindingChartWizardDialogProps> = ({
  open,
  onClose,
  document,
  chartNode,
  bindingDefinitions,
  dispatch,
}) => {
  const { t, text, count } = useWizardText();
  const chartType = resolveChartMappingTypeFromNode(chartNode);
  const dataSourceOptions = React.useMemo(
    () => Object.values(getDataSources(bindingDefinitions)),
    [bindingDefinitions],
  );

  const searchPlaceholder = t('designer.binding.chartFilters.searchPlaceholder');
  const [step, setStep] = React.useState(0);
  const [activeMappingIndex, setActiveMappingIndex] = React.useState(0);
  const [dataSources, setDataSources] = React.useState<WizardDataSourceState[]>(() =>
    buildInitialDataSources(chartNode, bindingDefinitions, dataSourceOptions, chartType),
  );
  const [quickEndpoint, setQuickEndpoint] = React.useState('');
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [isConnecting, setIsConnecting] = React.useState(false);
  const [toolbarConfig, setToolbarConfig] = React.useState<DesignerChartToolbarConfig>(() =>
    parseDesignerChartToolbarConfig(chartNode.props.chartToolbarConfig).enabled === true
      ? parseDesignerChartToolbarConfig(chartNode.props.chartToolbarConfig)
      : buildDefaultChartToolbarConfig(chartNode.id, searchPlaceholder),
  );
  const [quickConnectSession, setQuickConnectSession] = React.useState(0);

  const initializedFieldSourceRef = React.useRef<string | null>(null);

  const isOpening = useWizardOpening(open, chartNode.id);
  React.useEffect(() => {
    if (!open) {
      isOpening();
      initializedFieldSourceRef.current = null;
      return;
    }
    if (!isOpening()) {
      return;
    }

    const initialSources = buildInitialDataSources(chartNode, bindingDefinitions, dataSourceOptions, chartType);
    const primarySource = initialSources[0]?.dataSourceId
      ? bindingDefinitions.dataSources[initialSources[0].dataSourceId]
      : undefined;

    setDataSources(initialSources);
    setActiveMappingIndex(0);
    setQuickEndpoint(primarySource?.endpoint ?? '');
    setStep(0);
    setValidationError(null);
    setToolbarConfig(
      parseDesignerChartToolbarConfig(chartNode.props.chartToolbarConfig).enabled === true
        ? parseDesignerChartToolbarConfig(chartNode.props.chartToolbarConfig)
        : buildDefaultChartToolbarConfig(chartNode.id, searchPlaceholder),
    );
    initializedFieldSourceRef.current = primarySource && initialSources[0]?.dataSourceId
      ? buildDataSourceFieldsSyncKey(initialSources[0].dataSourceId, primarySource)
      : initialSources[0]?.dataSourceId ?? null;
    setQuickConnectSession((current) => current + 1);
  }, [chartNode, bindingDefinitions, dataSourceOptions, chartType, isOpening, open, searchPlaceholder]);

  const activeSource = dataSources[activeMappingIndex];
  const selectedDataSource = activeSource?.dataSourceId
    ? bindingDefinitions.dataSources[activeSource.dataSourceId]
    : undefined;
  const fieldSourceSyncKey = selectedDataSource && activeSource?.dataSourceId
    ? buildDataSourceFieldsSyncKey(activeSource.dataSourceId, selectedDataSource)
    : activeSource?.dataSourceId ?? '';

  React.useEffect(() => {
    if (!open || !selectedDataSource || !activeSource?.dataSourceId) {
      return;
    }
    if (initializedFieldSourceRef.current === fieldSourceSyncKey) {
      return;
    }
    initializedFieldSourceRef.current = fieldSourceSyncKey;

    const existingEntries = resolveNodeChartDataSourceEntries(chartNode, { chartTypeHint: chartType });
    const existingEntry = existingEntries[activeMappingIndex];
    if (!existingEntry || existingEntry.dataSourceRef !== activeSource.dataSourceId) {
      setDataSources((current) => current.map((entry, index) => (
        index === activeMappingIndex
          ? { ...entry, fieldMapping: buildDefaultChartFieldMapping(selectedDataSource.fields, chartType) }
          : entry
      )));
    }
  }, [activeMappingIndex, activeSource?.dataSourceId, chartNode, chartType, fieldSourceSyncKey, open, selectedDataSource]);

  const health = React.useMemo(
    () => collectNodeBindingHealth(document, bindingDefinitions, chartNode.id),
    [bindingDefinitions, chartNode.id, document],
  );

  const validateStep = (stepIndex: number): boolean => {
    if (stepIndex === 0) {
      if (dataSources.some((entry) => !entry.dataSourceId.trim())) {
        setValidationError(t('designer.binding.chartWizard.validation.connectEach'));
        return false;
      }
    }
    if (stepIndex === 1) {
      if (dataSources.some((entry) => !mappingHasRequiredFields(entry.fieldMapping))) {
        setValidationError(t('designer.binding.chartWizard.validation.mapEach'));
        return false;
      }
    }
    setValidationError(null);
    return true;
  };

  const upsertDataSourceAtIndex = (index: number, dataSource: DataSourceDefinition) => {
    dispatch({
      type: 'set-data-source',
      dataSourceId: dataSource.id,
      dataSource,
    });
    setDataSources((current) => current.map((entry, entryIndex) => (
      entryIndex === index
        ? {
          dataSourceId: dataSource.id,
          fieldMapping: buildDefaultChartFieldMapping(dataSource.fields, chartType),
        }
        : entry
    )));
    initializedFieldSourceRef.current = buildDataSourceFieldsSyncKey(dataSource.id, dataSource);
  };

  const addAnotherDataSource = () => {
    const nextId = dataSourceOptions.find((option) =>
      !dataSources.some((entry) => entry.dataSourceId === option.id),
    )?.id ?? dataSourceOptions[0]?.id ?? '';
    const nextSource = nextId ? bindingDefinitions.dataSources[nextId] : undefined;
    setDataSources((current) => [
      ...current,
      {
        dataSourceId: nextId,
        fieldMapping: buildDefaultChartFieldMapping(nextSource?.fields ?? [], chartType),
      },
    ]);
    setActiveMappingIndex(dataSources.length);
  };

  const removeDataSourceAtIndex = (index: number) => {
    if (dataSources.length <= 1) {
      return;
    }
    setDataSources((current) => current.filter((_, entryIndex) => entryIndex !== index));
    setActiveMappingIndex((current) => Math.max(0, Math.min(current, dataSources.length - 2)));
  };

  const handleApply = () => {
    const resolvedSources = dataSources
      .map((entry) => {
        const resolvedSource = bindingDefinitions.dataSources[entry.dataSourceId];
        if (!resolvedSource) {
          return null;
        }
        return {
          dataSource: resolvedSource,
          fieldMapping: entry.fieldMapping,
        };
      })
      .filter((entry): entry is { dataSource: DataSourceDefinition; fieldMapping: DesignerChartFieldMapping } => entry !== null);

    if (resolvedSources.length === 0) {
      setValidationError(t('designer.binding.formWizard.validation.connectFirst'));
      setStep(0);
      return;
    }

    for (const action of buildChartBindingWizardActions(chartNode, resolvedSources, { toolbarConfig })) {
      dispatch(action);
    }

    onClose();
  };

  if (!open) {
    return null;
  }

  const primarySummary = summarizeMapping(dataSources[0]?.fieldMapping ?? buildDefaultChartFieldMapping([], chartType), t);

  return (
    <DesignerDialogHostContext.Provider value>
      <StepWizardShell
        size="4xl"
        title={t('designer.binding.chartWizard.title')}
        titleIcon={BarChart3}
        subtitle={t('designer.binding.chartWizard.subtitle')}
        steps={buildWizardSteps(t, 'designer.binding.chartWizard', WIZARD_STEPS)}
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
          disabled: dataSources.every((entry) => !entry.dataSourceId.trim()),
        }}
      >
        <WizardStepError message={validationError} />

        {step === 0 ? (
          <div className="space-y-3">
            {dataSources.map((entry, index) => {
              const sourceLabel = index === 0
                ? t('designer.binding.chartWizard.primarySource')
                : text('designer.binding.chartWizard.additionalSource', { number: index + 1 });
              return (
                <FormSection
                  key={`chart-source-${index}`}
                  title={sourceLabel}
                  divided={index > 0}
                  headerExtra={index > 0 ? (
                    <AppButton
                      type="button"
                      intent="destructive-soft"
                      size="icon-sm"
                      disabled={isConnecting}
                      aria-label={text('designer.binding.chartWizard.removeSource', { name: sourceLabel })}
                      onClick={() => removeDataSourceAtIndex(index)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </AppButton>
                  ) : undefined}
                >
                  <BindingResourceQuickConnect
                    key={`${quickConnectSession}-${index}`}
                    bindingDefinitions={bindingDefinitions}
                    dataSourceId={entry.dataSourceId}
                    quickEndpoint={index === activeMappingIndex ? quickEndpoint : bindingDefinitions.dataSources[entry.dataSourceId]?.endpoint ?? ''}
                    onDataSourceIdChange={(nextId) => {
                      setActiveMappingIndex(index);
                      setDataSources((current) => current.map((currentEntry, entryIndex) => (
                        entryIndex === index ? { ...currentEntry, dataSourceId: nextId } : currentEntry
                      )));
                    }}
                    onQuickEndpointChange={index === activeMappingIndex ? setQuickEndpoint : () => {}}
                    onCreateResource={(dataSource) => upsertDataSourceAtIndex(index, dataSource)}
                    defaultMethod="GET"
                    methodFilter={['GET']}
                    fieldSource="response"
                    onBusyChange={setIsConnecting}
                  />
                </FormSection>
              );
            })}
            <AppButton
              type="button"
              intent="secondary"
              size="sm"
              onClick={addAnotherDataSource}
              disabled={dataSourceOptions.length === 0 || isConnecting}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('designer.binding.chartWizard.addSource')}
            </AppButton>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-3">
            {dataSources.length > 1 ? (
              <div className="flex flex-wrap gap-1.5">
                {dataSources.map((entry, index) => {
                  const label = bindingDefinitions.dataSources[entry.dataSourceId]?.name || entry.dataSourceId || text('designer.binding.chartWizard.additionalSource', { number: index + 1 });
                  return (
                    <AppButton
                      key={`mapping-tab-${index}`}
                      type="button"
                      intent={activeMappingIndex === index ? 'toggle-on' : 'secondary'}
                      size="sm"
                      aria-pressed={activeMappingIndex === index}
                      onClick={() => setActiveMappingIndex(index)}
                    >
                      {label}
                    </AppButton>
                  );
                })}
              </div>
            ) : null}
            {selectedDataSource ? (
                <BindingChartFieldMappingStep
                  availableFields={selectedDataSource.fields}
                  mapping={activeSource?.fieldMapping ?? buildDefaultChartFieldMapping(selectedDataSource.fields, chartType)}
                  chartType={chartType}
                  dataSourceOptions={Object.values(bindingDefinitions.dataSources).map((source) => ({
                    id: source.id,
                    name: source.name,
                  }))}
                  allowComparisonSeries={activeMappingIndex === 0 && (chartType === 'bar' || chartType === 'line')}
                  onChange={(nextMapping) => {
                    setDataSources((current) => current.map((entry, index) => (
                      index === activeMappingIndex
                        ? { ...entry, fieldMapping: nextMapping }
                        : entry
                    )));
                  }}
                />
            ) : <WizardNoResource />}
          </div>
        ) : null}

        {step === 2 ? (
          <BindingChartFilterConfigStep
            nodeId={chartNode.id}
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
                  { label: t('designer.binding.chartWizard.dataSources'), value: count(dataSources.length) },
                  {
                    label: t('designer.binding.chartWizard.chartType'),
                    value: t(`designer.binding.chartMapping.type.${chartType}`),
                  },
                  { label: t('designer.binding.chartMapping.category'), value: <bdi>{primarySummary.category}</bdi> },
                  { label: t('designer.binding.chartWizard.series'), value: <SeriesLines lines={primarySummary.series} /> },
                  {
                    label: t('designer.binding.chartFilters.runtimeFilters'),
                    value: t(toolbarConfig.runtimeEnabled
                      ? 'designer.binding.wizard.filtersOn'
                      : 'designer.binding.wizard.filtersOff'),
                  },
                ]}
              />
            </FormSection>
            {dataSources.length > 1 ? (
              <FormSection title={t('designer.binding.chartWizard.seriesBySource')} divided>
                <ul className="space-y-1 ps-[4px] text-sm">
                  {dataSources.map((entry, index) => (
                    <li key={`summary-source-${index}`} className={TEXT_SECONDARY_CLASS}>
                      <bdi className={`font-semibold ${TEXT_DEFAULT_CLASS}`}>
                        {bindingDefinitions.dataSources[entry.dataSourceId]?.name ?? entry.dataSourceId}
                      </bdi>
                      <SeriesLines lines={summarizeMapping(entry.fieldMapping, t).series} />
                    </li>
                  ))}
                </ul>
              </FormSection>
            ) : null}
          </div>
        ) : null}
      </StepWizardShell>
    </DesignerDialogHostContext.Provider>
  );
};
