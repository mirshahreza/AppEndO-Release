import * as React from 'react';
import { LayoutTemplate, Plus, Tag } from 'lucide-react';
import { StepWizardShell, type StepWizardStepDef } from '../../../../shared/ui/StepWizardShell';
import {
  FormField,
  FormSection,
  UiInput,
  UiSelect,
} from '../../../../shared/ui';
import type { AutoFormBuildConfig } from '../../../../domain/component-designer/autoFormTemplateBuilder';
import type { AutoTableBuildConfig } from '../../../../domain/component-designer/autoTableTemplateBuilder';
import type { NewLayoutPresetId } from '../../../../domain/component-designer/layout-presets/types';
import type { NewLayoutPresetCategory } from '../../../../domain/component-designer/layout-presets/newLayoutPresets';
import {
  CATALOG_OPERATOR_KIND_OPTIONS,
  parseCatalogKind,
  type CatalogKind,
} from '../../../../domain/component-designer/layout-presets/catalogSystemTags';
import { TEXT_MUTED_CLASS } from '../../../../shared/ui/neutralTones';
import { formatDeleteErrorMessage } from '../../../../shared/api/mutationErrorMessage';
import { useViewportTier } from '../../../../shared/lib/useViewportTier';
import { buildWizardSteps, useWizardText, WizardStepError } from '../bindingWizardParts';
import { sanitizeDesignerComponentNameInput } from '../../utils/componentName';
import { CreateTemplatesStep } from './CreateTemplatesStep';
import {
  type CatalogCreateKind,
  type CreateComponentIdentity,
  defaultCatalogKindForCreate,
} from './catalogCreateKinds';
import {
  CreateCrudSetWizardSteps,
  CRUD_SET_WIZARD_STEP_ICONS,
  type CreateCrudSetWizardHandle,
} from './CreateCrudSetWizardSteps';
import type { CrudSetSpec } from '../../../../domain/component-designer/crudSetSpec';

type CreateComponentKind = 'form' | 'grid' | CatalogCreateKind;

export type { CreateComponentIdentity };

export type CreateComponentWizardResult =
  | { kind: 'form'; config: AutoFormBuildConfig; identity: CreateComponentIdentity }
  | { kind: 'grid'; config: AutoTableBuildConfig; identity: CreateComponentIdentity }
  | { kind: 'crud-set'; spec: CrudSetSpec; identity: CreateComponentIdentity }
  | { kind: 'templates'; presetId: NewLayoutPresetId; identity: CreateComponentIdentity }
  | { kind: 'empty'; identity: CreateComponentIdentity };

type CreateComponentWizardDialogProps = {
  open: boolean;
  initialKind: CatalogCreateKind;
  onClose: () => void;
  /** The wizard stays open and shows the error when this rejects. */
  onComplete: (result: CreateComponentWizardResult) => void | Promise<void>;
};

const COPY_KEY: Record<CatalogCreateKind, string> = {
  'crud-set': 'designer.createWizard.crudSet',
  templates: 'designer.createWizard.templates',
  empty: 'designer.createWizard.empty',
};

const buildSteps = (kind: CatalogCreateKind, t: (key: string) => string): readonly StepWizardStepDef[] => (
  buildWizardSteps(t, 'designer.createWizard', [
    ...(kind === 'templates' ? [['templates', LayoutTemplate] as const] : []),
    ...(kind === 'crud-set' ? CRUD_SET_WIZARD_STEP_ICONS : []),
    ['name', Tag] as const,
  ])
);

const CATALOG_KIND_KEYS: Record<(typeof CATALOG_OPERATOR_KIND_OPTIONS)[number]['value'], string> = {
  custom: 'designer.createWizard.kindCustom',
  shell: 'designer.catalog.kind.shell',
  template: 'designer.catalog.kind.template',
};

export const CreateComponentWizardDialog: React.FC<CreateComponentWizardDialogProps> = ({
  open,
  initialKind,
  onClose,
  onComplete,
}) => {
  const { t } = useWizardText();
  const isPhone = useViewportTier() === 'phone';
  const [step, setStep] = React.useState(0);
  const [kind, setKind] = React.useState<CatalogCreateKind>(initialKind);
  const [componentName, setComponentName] = React.useState('');
  const [catalogKind, setCatalogKind] = React.useState<CatalogKind>(defaultCatalogKindForCreate());
  const [selectedCategory, setSelectedCategory] = React.useState<NewLayoutPresetCategory>('all');
  const [selectedPresetId, setSelectedPresetId] = React.useState<NewLayoutPresetId | null>(null);
  const [validationError, setValidationError] = React.useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const crudSetRef = React.useRef<CreateCrudSetWizardHandle>(null);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    setStep(0);
    setKind(initialKind);
    setComponentName('');
    setCatalogKind(defaultCatalogKindForCreate());
    setSelectedCategory('all');
    setSelectedPresetId(null);
    setValidationError(null);
  }, [initialKind, open]);

  const steps = React.useMemo(() => buildSteps(kind, t), [kind, t]);
  const lastStepIndex = steps.length - 1;
  const isNameStep = step === lastStepIndex;
  const showTemplates = kind === 'templates' && !isNameStep;
  const nameInvalid = isNameStep && componentName.trim() === '';
  const copyKey = COPY_KEY[kind];

  const validateCurrentStep = (): boolean => {
    if (kind === 'crud-set' && !isNameStep) {
      const result = crudSetRef.current?.handleNext(step, lastStepIndex);
      if (result === false) {
        return false;
      }
      if (result && typeof result === 'object' && typeof result.jumpTo === 'number') {
        if (!componentName.trim() && crudSetRef.current?.suggestedName) {
          setComponentName(sanitizeDesignerComponentNameInput(crudSetRef.current.suggestedName));
        }
        setStep(result.jumpTo);
        return false;
      }
      return true;
    }
    if (kind === 'templates' && !isNameStep) {
      if (!selectedPresetId) {
        setValidationError(t('designer.createWizard.templateRequired'));
        return false;
      }
      setValidationError(null);
      return true;
    }

    setValidationError(null);
    return true;
  };

  const collectIdentity = (): CreateComponentIdentity | null => {
    const name = componentName.trim();
    if (!name) {
      setValidationError(t('designer.draft.nameRequired'));
      return null;
    }
    return {
      name,
      catalogKind,
    };
  };

  const submit = async (result: CreateComponentWizardResult) => {
    setValidationError(null);
    setIsSubmitting(true);
    try {
      await onComplete(result);
    } catch (error) {
      setValidationError(formatDeleteErrorMessage(error, t, 'designer.createWizard.createFailed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreate = async () => {
    if (isSubmitting) {
      return;
    }
    const identity = collectIdentity();
    if (!identity) {
      return;
    }

    if (kind === 'templates') {
      if (!selectedPresetId) {
        setValidationError(t('designer.createWizard.templateRequired'));
        setStep(0);
        return;
      }
      await submit({ kind: 'templates', presetId: selectedPresetId, identity });
      return;
    }
    if (kind === 'crud-set') {
      const spec = crudSetRef.current?.getSpec(identity);
      if (!spec) {
        return;
      }
      await submit({ kind: 'crud-set', spec, identity });
      return;
    }

    await submit({ kind: 'empty', identity });
  };

  const canFinish = !nameInvalid && (kind !== 'templates' || Boolean(selectedPresetId));

  if (!open) {
    return null;
  }

  return (
    <StepWizardShell
      size="maximized"
      title={t(`${copyKey}.title`)}
      titleIcon={Plus}
      subtitle={t(`${copyKey}.subtitle`)}
      steps={steps}
      isBusy={isSubmitting}
      {...(isPhone && kind === 'crud-set' ? { marker: 'number' as const, showStepLabels: false } : {})}
      step={step}
      onStepChange={(next) => {
        setValidationError(null);
        setStep(next);
      }}
      onClose={onClose}
      onNext={() => validateCurrentStep()}
      canMoveNext={step < lastStepIndex}
      canActivateStep={(index) => index <= step}
      bodyInnerClassName={showTemplates ? '!overflow-hidden flex flex-col min-h-0' : undefined}
      finalStepAction={{
        label: t('actions.create'),
        icon: <Plus className="h-3.5 w-3.5" aria-hidden />,
        onClick: handleCreate,
        disabled: !canFinish,
      }}
    >
      <WizardStepError message={validationError} />

      {showTemplates ? (
        <CreateTemplatesStep
          selectedCategory={selectedCategory}
          onCategoryChange={setSelectedCategory}
          selectedPresetId={selectedPresetId}
          onSelectPreset={(presetId) => {
            setSelectedPresetId(presetId);
            setValidationError(null);
          }}
        />
      ) : null}

      {kind === 'crud-set' ? (
        <div className={isNameStep ? 'empty:hidden' : 'flex min-h-0 flex-1 flex-col'}>
          <CreateCrudSetWizardSteps ref={crudSetRef} open={open} visibleStep={step} />
        </div>
      ) : null}

      {isNameStep ? (
        <FormSection title={t('designer.createWizard.identity')}>
          <FormField label={t('designer.draft.nameLabel')} required>
            <UiInput
              size="sm"
              autoDir={false}
              value={componentName}
              onChange={(event) => setComponentName(sanitizeDesignerComponentNameInput(event.target.value))}
              ariaLabel={t('designer.draft.nameLabel')}
              disabled={isSubmitting}
              dir="ltr"
              placeholder="order-summary"
            />
            <p className={`ps-[4px] pt-1 text-xs ${TEXT_MUTED_CLASS}`}>{t('designer.createWizard.nameHint')}</p>
          </FormField>
          <FormField label={t('designer.catalog.kind.label')} required>
            <UiSelect
              size="sm"
              ariaLabel={t('designer.catalog.kind.label')}
              disabled={isSubmitting}
              value={catalogKind}
              onChange={(event) => setCatalogKind(parseCatalogKind(event.target.value))}
            >
              {CATALOG_OPERATOR_KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{t(CATALOG_KIND_KEYS[option.value])}</option>
              ))}
            </UiSelect>
          </FormField>
        </FormSection>
      ) : null}
    </StepWizardShell>
  );
};
