import * as React from 'react';
import {
  ClipboardCheck,
  Link2,
  Wand2,
} from 'lucide-react';
import type { DataSourceDefinition, DesignerAction, DesignerBindingDefinitions, DesignerDocument, DesignerNode } from '../../../domain/component-designer/types';
import {
  buildDefaultFieldMappings,
  buildFormBindingWizardActions,
  collectBindableRegionFieldNodes,
  FORM_BINDING_ADVANCED_SCENARIOS,
  FORM_BINDING_PRIMARY_SCENARIOS,
  mergeResourceFieldsFromMappings,
  resolveFormWizardRecordFieldOptions,
  summarizeFormBindingPreview,
  type FormBindingScenario,
  type FormBindingSuccessBehavior,
  type FormFieldMappingDraft,
} from '../../../domain/component-designer/bindingResourceModel';
import { getDataSources } from '../../../domain/component-designer/bindingRegistry';
import { collectRegionBindingHealth } from '../../../domain/component-designer/bindingDiagnostics';
import { getNodeRegionDataSourceRef } from '../../../domain/component-designer/bindingRegionEngine';
import { AppSurfaceBox } from '../../../shared/ui/AppSurfaceBox';
import { StepWizardShell } from '../../../shared/ui/StepWizardShell';
import { DesignerDialogHostContext } from '../../../shared/ui/designerDialogHostContext';
import { FormSection, UiCheckbox, UiCheckboxChoiceGroup, UiSelect } from '../../../shared/ui';
import { NativeButton } from '../../../shared/ui/NativeButton';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { cn } from '../../../lib/utils';
import { BindingHealthSummary } from './BindingHealthSummary';
import { BindingResourceQuickConnect } from './BindingResourceQuickConnect';
import {
  buildWizardSteps,
  SubmitTarget,
  useWizardText,
  WizardCode,
  WizardFacts,
  WizardNotice,
  WizardStepError,
  useWizardOpening,
} from './bindingWizardParts';

const WIZARD_STEPS = [
  ['connect', Wand2],
  ['mapFields', Link2],
  ['done', ClipboardCheck],
] as const;

const MAPPING_ROW_CLASS = 'grid grid-cols-[2.5rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 px-3 py-2';

const SUCCESS_OPTIONS: ReadonlyArray<Exclude<FormBindingSuccessBehavior, 'none'>> = ['refresh', 'toast', 'reset', 'close'];

const ScenarioCards: React.FC<{
  scenarios: readonly FormBindingScenario[];
  value: FormBindingScenario;
  onChange: (scenario: FormBindingScenario) => void;
}> = ({ scenarios, value, onChange }) => {
  const { t } = useWizardText();
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {scenarios.map((scenario) => (
        <NativeButton
          key={scenario}
          aria-pressed={value === scenario}
          className={cn(
            'rounded-lg border p-3 text-start transition-colors',
            value === scenario
              ? 'border-primary-500 bg-primary-subtle ring-1 ring-primary-500'
              : cn(BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS, 'hover:border-primary-500'),
          )}
          onClick={() => onChange(scenario)}
        >
          <span className={cn('block text-sm font-semibold', TEXT_STRONG_CLASS)}>
            {t(`designer.binding.formWizard.scenario.${scenario}.title`)}
          </span>
          <span className={cn('mt-1 block text-xs', TEXT_SECONDARY_CLASS)}>
            {t(`designer.binding.formWizard.scenario.${scenario}.hint`)}
          </span>
        </NativeButton>
      ))}
    </div>
  );
};

type BindingFormWizardDialogProps = {
  open: boolean;
  onClose: () => void;
  document: DesignerDocument;
  regionNode: DesignerNode;
  bindingDefinitions: DesignerBindingDefinitions;
  dispatch: React.Dispatch<DesignerAction>;
};

export const BindingFormWizardDialog: React.FC<BindingFormWizardDialogProps> = ({
  open,
  onClose,
  document,
  regionNode,
  bindingDefinitions,
  dispatch,
}) => {
  const { t, text } = useWizardText();
  const dataSourceOptions = React.useMemo(
    () => Object.values(getDataSources(bindingDefinitions)),
    [bindingDefinitions],
  );

  const [step, setStep] = React.useState(0);
  const [scenario, setScenario] = React.useState<FormBindingScenario>('createEdit');
  const [showAdvancedScenarios, setShowAdvancedScenarios] = React.useState(false);
  const [dataSourceId, setDataSourceId] = React.useState(() => getNodeRegionDataSourceRef(regionNode) ?? dataSourceOptions[0]?.id ?? '');
  const [quickEndpoint, setQuickEndpoint] = React.useState('');
  const [fieldMappings, setFieldMappings] = React.useState<FormFieldMappingDraft[]>(() =>
    buildDefaultFieldMappings(document, regionNode.id, bindingDefinitions),
  );
  const [successBehaviors, setSuccessBehaviors] = React.useState<Array<Exclude<FormBindingSuccessBehavior, 'none'>>>(['refresh']);
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [isConnecting, setIsConnecting] = React.useState(false);
  const [quickConnectSession, setQuickConnectSession] = React.useState(0);

  const bindableFieldNodes = React.useMemo(
    () => collectBindableRegionFieldNodes(document, regionNode.id, bindingDefinitions, { dataSourceId }),
    [bindingDefinitions, dataSourceId, document, regionNode.id],
  );

  const suggestedFields = React.useMemo(
    () => resolveFormWizardRecordFieldOptions(
      bindingDefinitions.dataSources[dataSourceId]?.fields ?? [],
      fieldMappings.filter((mapping) => mapping.enabled),
      bindableFieldNodes,
    ),
    [bindableFieldNodes, bindingDefinitions.dataSources, dataSourceId, fieldMappings],
  );

  const isOpening = useWizardOpening(open, regionNode.id);
  React.useEffect(() => {
    if (!isOpening()) {
      return;
    }

    const existingRef = getNodeRegionDataSourceRef(regionNode);
    const existingSource = existingRef ? bindingDefinitions.dataSources[existingRef] : undefined;
    const initialSourceId = existingRef ?? dataSourceOptions[0]?.id ?? '';

    setStep(0);
    setScenario('createEdit');
    setShowAdvancedScenarios(false);
    setDataSourceId(initialSourceId);
    setQuickEndpoint(existingSource?.endpoint ?? '');
    setFieldMappings(buildDefaultFieldMappings(document, regionNode.id, bindingDefinitions, {
      dataSourceId: initialSourceId,
    }));
    setSuccessBehaviors(['refresh']);
    setValidationError(null);
    setQuickConnectSession((current) => current + 1);
  }, [isOpening, regionNode.id, document, bindingDefinitions, dataSourceOptions]);

  React.useEffect(() => {
    if (!open || !dataSourceId) {
      return;
    }

    setFieldMappings(buildDefaultFieldMappings(document, regionNode.id, {
      ...bindingDefinitions,
      dataSources: {
        ...bindingDefinitions.dataSources,
        [dataSourceId]: mergeResourceFieldsFromMappings(
          bindingDefinitions.dataSources[dataSourceId] ?? {
            id: dataSourceId,
            name: dataSourceId,
            endpoint: '',
            fields: [],
          },
          suggestedFields,
        ),
      },
    }, { dataSourceId }));
  // Re-map when resource changes; suggestedFields intentionally excluded to avoid loops on every mapping edit.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, dataSourceId, regionNode.id, document, bindingDefinitions]);

  const preview = React.useMemo(
    () => summarizeFormBindingPreview(document, bindingDefinitions, {
      scenario,
      regionNodeId: regionNode.id,
      dataSourceId,
      fieldMappings,
      successBehaviors,
      submitEventTarget: regionNode.type === 'html' ? 'onSubmit' : 'onClick',
    }),
    [bindingDefinitions, dataSourceId, document, fieldMappings, regionNode.id, regionNode.type, scenario, successBehaviors],
  );

  const health = React.useMemo(
    () => collectRegionBindingHealth(document, bindingDefinitions, regionNode),
    [bindingDefinitions, document, regionNode],
  );

  const validateStep = (stepIndex: number): boolean => {
    if (stepIndex === 0 && !dataSourceId.trim()) {
      setValidationError(t('designer.binding.formWizard.validation.connectFirst'));
      return false;
    }

    if (stepIndex === 1 && fieldMappings.filter((mapping) => mapping.enabled && mapping.column.trim()).length === 0) {
      setValidationError(t('designer.binding.formWizard.validation.enableMapping'));
      return false;
    }

    setValidationError(null);
    return true;
  };

  const handleNext = (): boolean => validateStep(step);

  const upsertDataSource = (dataSource: DataSourceDefinition) => {
    dispatch({
      type: 'set-data-source',
      dataSourceId: dataSource.id,
      dataSource,
    });
    setDataSourceId(dataSource.id);
    setFieldMappings(buildDefaultFieldMappings(document, regionNode.id, {
      ...bindingDefinitions,
      dataSources: {
        ...bindingDefinitions.dataSources,
        [dataSource.id]: dataSource,
      },
    }, { dataSourceId: dataSource.id }));
  };

  const handleApply = () => {
    if (!dataSourceId.trim()) {
      setValidationError(t('designer.binding.formWizard.validation.connectFirst'));
      setStep(0);
      return;
    }

    const mappedColumns = fieldMappings
      .filter((mapping) => mapping.enabled && mapping.column.trim().length > 0)
      .map((mapping) => mapping.column.trim());

    const currentSource = bindingDefinitions.dataSources[dataSourceId];
    if (currentSource) {
      const merged = mergeResourceFieldsFromMappings(currentSource, mappedColumns);
      if (merged.fields.length !== currentSource.fields.length) {
        upsertDataSource(merged);
      }
    }

    const actions = buildFormBindingWizardActions(document, bindingDefinitions, {
      scenario,
      regionNodeId: regionNode.id,
      dataSourceId,
      fieldMappings,
      successBehaviors,
      submitEventTarget: regionNode.type === 'html' ? 'onSubmit' : 'onClick',
    });

    for (const action of actions) {
      dispatch(action);
    }

    onClose();
  };

  const updateFieldMapping = (nodeId: string, patch: Partial<FormFieldMappingDraft>) => {
    setFieldMappings((current) =>
      current.map((mapping) => (mapping.nodeId === nodeId ? { ...mapping, ...patch } : mapping)),
    );
  };

  const selectedDataSource = dataSourceId ? getDataSources(bindingDefinitions)[dataSourceId] : undefined;
  const availableColumns = React.useMemo(
    () => resolveFormWizardRecordFieldOptions(
      selectedDataSource?.fields ?? [],
      fieldMappings,
      bindableFieldNodes,
    ),
    [bindableFieldNodes, fieldMappings, selectedDataSource?.fields],
  );
  const mappedFieldCount = fieldMappings.filter((mapping) => mapping.enabled && mapping.column.trim()).length;
  const skipsSubmitStep = scenario === 'detail' || scenario === 'search';

  if (!open) {
    return null;
  }

  return (
    <DesignerDialogHostContext.Provider value>
      <StepWizardShell
      size="5xl"
      title={t('designer.binding.formWizard.title')}
      titleIcon={Wand2}
      subtitle={t('designer.binding.formWizard.subtitle')}
      steps={buildWizardSteps(t, 'designer.binding.formWizard', WIZARD_STEPS)}
      isBusy={isConnecting}
      step={step}
      onStepChange={(next) => {
        setValidationError(null);
        setStep(next);
      }}
      onClose={onClose}
      onBackdropClick={onClose}
      onNext={handleNext}
      bodyInnerClassName={step === 1 ? '!overflow-hidden flex flex-col min-h-0' : undefined}
      finalStepAction={{
        label: t('designer.binding.formWizard.finalAction'),
        icon: <Link2 className="h-3.5 w-3.5" aria-hidden />,
        onClick: handleApply,
        disabled: !dataSourceId.trim() || mappedFieldCount === 0,
      }}
    >
      <WizardStepError message={validationError} />

      {step === 0 ? (
        <div className="flex flex-col gap-4">
          <FormSection title={t('designer.binding.formWizard.whatShouldFormDo')}>
            <ScenarioCards
              scenarios={FORM_BINDING_PRIMARY_SCENARIOS.map((option) => option.value)}
              value={scenario}
              onChange={setScenario}
            />
            <NativeButton
              className="py-1 ps-[4px] text-xs font-semibold text-primary-700 hover:underline"
              aria-expanded={showAdvancedScenarios}
              onClick={() => setShowAdvancedScenarios((current) => !current)}
            >
              {t(showAdvancedScenarios
                ? 'designer.binding.formWizard.hideAdvancedScenarios'
                : 'designer.binding.formWizard.moreScenarios')}
            </NativeButton>
            {showAdvancedScenarios ? (
              <ScenarioCards
                scenarios={FORM_BINDING_ADVANCED_SCENARIOS.map((option) => option.value)}
                value={scenario}
                onChange={setScenario}
              />
            ) : null}
          </FormSection>

          <BindingResourceQuickConnect
            key={quickConnectSession}
            bindingDefinitions={bindingDefinitions}
            dataSourceId={dataSourceId}
            quickEndpoint={quickEndpoint}
            suggestedFields={suggestedFields}
            onDataSourceIdChange={setDataSourceId}
            onQuickEndpointChange={setQuickEndpoint}
            onCreateResource={upsertDataSource}
            onBusyChange={setIsConnecting}
          />
        </div>
      ) : null}

      {step === 1 ? (
        fieldMappings.length === 0 ? (
          <WizardNotice tone="info">
            <p className={cn('font-semibold', TEXT_STRONG_CLASS)}>{t('designer.binding.formWizard.noInputsTitle')}</p>
            <p className="mt-1">{t('designer.binding.formWizard.noInputsHint')}</p>
          </WizardNotice>
        ) : (
          <AppSurfaceBox
            title={t('designer.binding.formWizard.mapFieldsTitle')}
            headerExtra={(
              <span className={cn('text-xs', TEXT_MUTED_CLASS)}>
                {text('designer.binding.formWizard.mappedCount', { count: mappedFieldCount })}
              </span>
            )}
            fill
            bodyClassName="!p-0"
          >
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className={cn(MAPPING_ROW_CLASS, 'shrink-0 border-b text-xs font-semibold', BORDER_DEFAULT_CLASS, TEXT_MUTED_CLASS)}>
                <span>{t('designer.binding.formWizard.columnMap')}</span>
                <span>{t('designer.binding.formWizard.columnInput')}</span>
                <span>{t('designer.binding.formWizard.columnRecordField')}</span>
              </div>
              <div className={cn('min-h-0 flex-1 divide-y overflow-y-auto', DIVIDE_SUBTLE_CLASS)}>
                {fieldMappings.map((mapping) => {
                  const bindable = document.nodes[mapping.nodeId];
                  const label = typeof bindable?.props.label === 'string'
                    ? bindable.props.label
                    : mapping.nodeId;

                  return (
                    <div key={mapping.nodeId} className={MAPPING_ROW_CLASS}>
                      <UiCheckbox
                        checked={mapping.enabled}
                        onChange={(event) => updateFieldMapping(mapping.nodeId, { enabled: event.target.checked })}
                        ariaLabel={text('designer.binding.formWizard.mapFieldAria', { label })}
                      />
                      <span className={cn('truncate text-sm', TEXT_DEFAULT_CLASS)}><bdi>{label}</bdi></span>
                      <UiSelect
                        size="sm"
                        nested
                        className="w-full"
                        placeholder={t('designer.binding.formWizard.selectField')}
                        value={mapping.column}
                        disabled={!mapping.enabled}
                        onChange={(event) => updateFieldMapping(mapping.nodeId, { column: event.target.value })}
                        ariaLabel={text('designer.binding.formWizard.recordFieldFor', { label })}
                      >
                        {availableColumns.length === 0 ? (
                          <option value={mapping.column}>{mapping.column || mapping.fieldKey}</option>
                        ) : (
                          availableColumns.map((column) => (
                            <option key={`${mapping.nodeId}:${column}`} value={column}>{column}</option>
                          ))
                        )}
                      </UiSelect>
                    </div>
                  );
                })}
              </div>
            </div>
          </AppSurfaceBox>
        )
      ) : null}

      {step === 2 ? (
        <div className="flex flex-col gap-3">
          {!skipsSubmitStep ? (
            <FormSection title={t('designer.binding.formWizard.afterSave')}>
              <p className={cn('ps-[4px] text-sm', TEXT_SECONDARY_CLASS)}>{t('designer.binding.formWizard.afterSaveHint')}</p>
              <UiCheckboxChoiceGroup
                idPrefix="form-wizard-success"
                options={SUCCESS_OPTIONS.map((value) => ({
                  id: value,
                  label: t(`designer.binding.formWizard.success.${value}`),
                  checked: successBehaviors.includes(value),
                  onChange: (checked: boolean) => setSuccessBehaviors((current) => (
                    checked
                      ? [...current.filter((entry) => entry !== value), value]
                      : current.filter((entry) => entry !== value)
                  )),
                }))}
              />
            </FormSection>
          ) : (
            <WizardNotice tone="info">{t('designer.binding.formWizard.noSubmitHint')}</WizardNotice>
          )}

          <BindingHealthSummary summary={health} />

          <FormSection title={t('designer.binding.formWizard.requestPreview')} divided>
            <WizardFacts
              facts={[
                ...(preview.loadEndpoint ? [{
                  label: t('designer.binding.formWizard.factLoad'),
                  value: <WizardCode>GET {preview.loadEndpoint}</WizardCode>,
                }] : []),
                ...(!skipsSubmitStep ? [{
                  label: t('designer.binding.formWizard.factSubmit'),
                  value: <SubmitTarget method={preview.submitMethod} endpoint={preview.submitEndpoint} createEndpoint={preview.submitCreateEndpoint} />,
                }] : []),
                {
                  label: t('designer.binding.formWizard.factBody'),
                  value: text('designer.binding.formWizard.mappedCount', { count: preview.mappedFieldCount }),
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
