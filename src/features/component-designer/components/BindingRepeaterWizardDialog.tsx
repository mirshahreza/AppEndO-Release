import * as React from 'react';
import { ClipboardCheck, Link2, List, Repeat } from 'lucide-react';
import type { DataSourceDefinition, DesignerAction, DesignerBindingDefinitions, DesignerDocument, DesignerNode } from '../../../domain/component-designer/types';
import {
  buildRepeaterBindingWizardActions,
  getNodeRepeaterListResourceRef,
} from '../../../domain/component-designer/bindingRepeaterEngine';
import { buildRepeaterListRequestPreview } from '../../../domain/component-designer/bindingPayloadPreview';
import { getDataSources } from '../../../domain/component-designer/bindingRegistry';
import { collectNodeBindingHealth } from '../../../domain/component-designer/bindingDiagnostics';
import { FormSection } from '../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { StepWizardShell } from '../../../shared/ui/StepWizardShell';
import { DesignerDialogHostContext } from '../../../shared/ui/designerDialogHostContext';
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
  ['connect', Repeat],
  ['preview', List],
  ['done', ClipboardCheck],
] as const;

type BindingRepeaterWizardDialogProps = {
  open: boolean;
  onClose: () => void;
  document: DesignerDocument;
  repeaterNode: DesignerNode;
  bindingDefinitions: DesignerBindingDefinitions;
  dispatch: React.Dispatch<DesignerAction>;
};

export const BindingRepeaterWizardDialog: React.FC<BindingRepeaterWizardDialogProps> = ({
  open,
  onClose,
  document,
  repeaterNode,
  bindingDefinitions,
  dispatch,
}) => {
  const { t } = useWizardText();
  const dataSourceOptions = React.useMemo(
    () => Object.values(getDataSources(bindingDefinitions)),
    [bindingDefinitions],
  );

  const [step, setStep] = React.useState(0);
  const [dataSourceId, setDataSourceId] = React.useState(() => getNodeRepeaterListResourceRef(repeaterNode) ?? dataSourceOptions[0]?.id ?? '');
  const [quickEndpoint, setQuickEndpoint] = React.useState('');
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [isConnecting, setIsConnecting] = React.useState(false);
  const [quickConnectSession, setQuickConnectSession] = React.useState(0);

  const selectedDataSource = dataSourceId ? bindingDefinitions.dataSources[dataSourceId] : undefined;

  const isOpening = useWizardOpening(open, repeaterNode.id);
  React.useEffect(() => {
    if (!isOpening()) {
      return;
    }

    const existingRef = getNodeRepeaterListResourceRef(repeaterNode);
    const existingSource = existingRef ? bindingDefinitions.dataSources[existingRef] : undefined;
    const initialSourceId = existingRef ?? dataSourceOptions[0]?.id ?? '';

    setStep(0);
    setDataSourceId(initialSourceId);
    setQuickEndpoint(existingSource?.endpoint ?? '');
    setValidationError(null);
    setQuickConnectSession((current) => current + 1);
  }, [isOpening, repeaterNode, bindingDefinitions, dataSourceOptions]);

  const requestPreview = dataSourceId ? buildRepeaterListRequestPreview(dataSourceId, bindingDefinitions) : null;
  const health = React.useMemo(
    () => collectNodeBindingHealth(document, bindingDefinitions, repeaterNode.id),
    [bindingDefinitions, document, repeaterNode.id],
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
    dispatch({
      type: 'set-data-source',
      dataSourceId: dataSource.id,
      dataSource,
    });
    setDataSourceId(dataSource.id);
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

    for (const action of buildRepeaterBindingWizardActions(repeaterNode, resolvedSource)) {
      dispatch(action);
    }

    onClose();
  };

  if (!open) {
    return null;
  }

  const previewFields = selectedDataSource?.fields ?? [];

  return (
    <DesignerDialogHostContext.Provider value>
      <StepWizardShell
        size="3xl"
        title={t('designer.bindingRepeater.title')}
        titleIcon={Repeat}
        subtitle={t('designer.bindingRepeater.subtitle')}
        steps={buildWizardSteps(t, 'designer.bindingRepeater', WIZARD_STEPS)}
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
            suggestedFields={previewFields}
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
          <div className="flex flex-col gap-3">
            {previewFields.length > 0 ? (
              <FormSection title={t('designer.bindingRepeater.arrayItemFields')}>
                <p className={`ps-[4px] text-sm ${TEXT_SECONDARY_CLASS}`}>
                  {t('designer.bindingRepeater.arrayItemFieldsHint')}
                </p>
                <ul className="space-y-1 ps-[4px]">
                  {previewFields.map((field) => (
                    <li key={field}><WizardCode>item.{field}</WizardCode></li>
                  ))}
                </ul>
              </FormSection>
            ) : (
              <WizardNotice tone="warning">{t('designer.bindingRepeater.noFieldsHint')}</WizardNotice>
            )}

            {requestPreview ? (
              <BindingRequestPreview
                summary={{
                  method: requestPreview.method,
                  endpoint: requestPreview.endpoint,
                  bodyEntries: [],
                  onSuccess: t('designer.bindingRepeater.onSuccessOnePerRow'),
                }}
              />
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex flex-col gap-3">
            <FormSection title={t('designer.bindingRepeater.dataPathTitle')}>
              <p className={`ps-[4px] text-sm ${TEXT_SECONDARY_CLASS}`}>
                {t('designer.bindingRepeater.dataPathHint')}
              </p>
            </FormSection>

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
