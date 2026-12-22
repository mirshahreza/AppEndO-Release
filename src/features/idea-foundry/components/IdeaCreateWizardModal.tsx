import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Layers, Lightbulb, Package, Sparkles, Users } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import type {
  CreateProductIdeaInput,
  IdeaPackageHome,
  IdeaTeamModel,
  IdeaTeamPerson,
  ProductIdeaRecord,
} from '../../../shared/api/contracts/idea-foundry/types';
import {
  DEFAULT_IDEA_ICON,
  DEFAULT_IDEA_IMPORTANCE,
  DEFAULT_IDEA_MATURITY,
  DEFAULT_IDEA_SCALE,
  DEFAULT_IDEA_TARGET_KIND,
  IDEA_WHOLE_PACKAGE_SECTION_KEY,
  type IdeaImportance,
  type IdeaScale,
  type IdeaTargetKind,
} from '../../../shared/api/contracts/idea-foundry/types';
import { markdownToolbarProps } from '../../../shared/lib/markdownEditorToolbar';
import { DesignerMarkdownEditorField } from '../../../shared/ui/DesignerFormFields';
import { AiAssistFormField, AiFieldAssistSectionProvider, DialogBand, FORM_FIELD_ERROR_CLASS, FormSection, QueryErrorPanel, StepWizardShell, UiInput, UiOptionCardGroup, type StepWizardStepDef, type UiOptionCardOption } from '../../../shared/ui';
import { TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { cn } from '../../../lib/utils';
import {
  IDEA_IMPORTANCE_OPTIONS,
  IDEA_SCALE_OPTIONS,
  IDEA_TARGET_KIND_OPTIONS,
  withLeadModel,
  type IdeaOptionCard,
} from '../ideaFoundryCatalog';
import { IdeaIconPickerField } from './IdeaIconPickerField';
import { IdeaTeamStep } from './IdeaTeamStep';

type IdeaCreateForm = Omit<CreateProductIdeaInput, 'decisionMaker'> & {
  decisionMaker: IdeaTeamPerson | null;
};

const EMPTY_FORM: IdeaCreateForm = {
  title: '',
  description: '',
  icon: null,
  importance: DEFAULT_IDEA_IMPORTANCE,
  scale: DEFAULT_IDEA_SCALE,
  maturity: DEFAULT_IDEA_MATURITY,
  targetKind: DEFAULT_IDEA_TARGET_KIND,
  packageId: null,
  packageTitle: null,
  sectionKey: null,
  sectionTitle: null,
  frontOffice: '',
  backOffice: '',
  note: '',
  decisionMaker: null,
  collaborators: [],
  models: [],
};

const formFromIdea = (idea: ProductIdeaRecord): IdeaCreateForm => ({
  title: idea.title,
  description: idea.description,
  icon: idea.icon,
  importance: idea.importance,
  scale: idea.scale,
  maturity: idea.maturity,
  targetKind: idea.targetKind,
  packageId: idea.packageId,
  packageTitle: idea.packageTitle,
  sectionKey: idea.sectionKey,
  sectionTitle: idea.sectionTitle,
  frontOffice: idea.frontOffice,
  backOffice: idea.backOffice,
  note: idea.note ?? '',
  decisionMaker: idea.decisionMaker,
  collaborators: [...idea.collaborators],
  models: [...idea.models],
});

const pickDefaultTeamModels = (models: readonly IdeaTeamModel[]): IdeaTeamModel[] => {
  const preferred = models.find((model) => model.isDefault) ?? models[0];
  return preferred ? [preferred] : [];
};

const emptyCreateForm = (
  actor: IdeaTeamPerson | null,
  availableModels: readonly IdeaTeamModel[],
): IdeaCreateForm => ({
  ...EMPTY_FORM,
  decisionMaker: actor,
  models: pickDefaultTeamModels(availableModels),
});

const toOptionCards = (
  options: readonly IdeaOptionCard[],
  t: (key: string) => string,
): UiOptionCardOption[] => options.map((option) => ({
  value: option.value,
  title: t(option.labelKey),
  description: option.descriptionKey ? t(option.descriptionKey) : undefined,
  icon: option.icon,
  tone: option.tone,
}));

type IdeaWizardMode = 'create' | 'reconfigure';

type IdeaCreateWizardModalProps = {
  open: boolean;
  isSaving: boolean;
  error: string | null;
  homes: readonly IdeaPackageHome[];
  homesLoading?: boolean;
  /** Set when the package list could not be loaded, so it is not shown as an empty catalog. */
  homesLoadError?: string | null;
  onRetryHomes?: () => void;
  homesRetrying?: boolean;
  actor: IdeaTeamPerson | null;
  availableModels: readonly IdeaTeamModel[];
  modelsLoading?: boolean;
  modelsLoadError?: string | null;
  onRetryModels?: () => void;
  modelsRetrying?: boolean;
  mode?: IdeaWizardMode;
  initialIdea?: ProductIdeaRecord | null;
  onClose: () => void;
  onClearError?: () => void;
  onCreate: (input: CreateProductIdeaInput) => void;
};

export const IdeaCreateWizardModal: React.FC<IdeaCreateWizardModalProps> = ({
  open,
  isSaving,
  error,
  homes,
  homesLoading = false,
  homesLoadError = null,
  onRetryHomes,
  homesRetrying = false,
  actor,
  availableModels,
  modelsLoading = false,
  modelsLoadError = null,
  onRetryModels,
  modelsRetrying = false,
  mode = 'create',
  initialIdea = null,
  onClose,
  onClearError,
  onCreate,
}) => {
  const t = useOptionalCultureT();
  const cardColumns = useViewportTier() === 'phone' ? 1 : 2;
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<IdeaCreateForm>(EMPTY_FORM);
  const [homeTouched, setHomeTouched] = useState(false);
  const [teamTouched, setTeamTouched] = useState(false);
  /** Step where Next was refused; its message disappears as soon as the fields are filled. */
  const [refusedStep, setRefusedStep] = useState<number | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setStep(0);
      setForm(
        mode === 'reconfigure' && initialIdea
          ? formFromIdea(initialIdea)
          : emptyCreateForm(actor, availableModels),
      );
      setHomeTouched(false);
      setTeamTouched(false);
      setRefusedStep(null);
      return;
    }
    if (mode === 'reconfigure') return;
    setForm((prev) => {
      let next = prev;
      if (actor) {
        if (!next.decisionMaker) {
          next = { ...next, decisionMaker: actor };
        } else if (next.decisionMaker.userId === actor.userId) {
          next = { ...next, decisionMaker: actor };
        }
      }
      if (next.models.length === 0) {
        const defaults = pickDefaultTeamModels(availableModels);
        if (defaults.length > 0) {
          next = { ...next, models: defaults };
        }
      }
      return next;
    });
  }, [actor, availableModels, initialIdea, mode, open]);

  const sparkNeighborFields = useMemo(() => [
    { label: t('ideaFoundry.sort.title'), value: form.title },
    { label: t('ideaFoundry.wizard.description'), value: form.description },
  ], [form.description, form.title, t]);

  const surfaceNeighborFields = useMemo(() => [
    { label: t('ideaFoundry.sort.title'), value: form.title },
    { label: t('ideaFoundry.wizard.description'), value: form.description },
    { label: t('ideaFoundry.view.frontOffice'), value: form.frontOffice },
    { label: t('ideaFoundry.view.backOffice'), value: form.backOffice },
  ], [form.backOffice, form.description, form.frontOffice, form.title, t]);

  const wizardSteps = useMemo<readonly StepWizardStepDef[]>(() => [
    {
      title: t('ideaFoundry.view.spark'),
      icon: Lightbulb,
      description: t('ideaFoundry.wizard.spark.description'),
      tone: 'indigo',
    },
    {
      title: t('ideaFoundry.wizard.domain'),
      icon: Package,
      description: t('ideaFoundry.wizard.domain.description'),
      tone: 'violet',
    },
    {
      title: t('ideaFoundry.wizard.surfaces'),
      icon: Layers,
      description: t('ideaFoundry.wizard.surfaces.description'),
      tone: 'emerald',
    },
    {
      title: t('ideaFoundry.wizard.weight'),
      icon: Sparkles,
      description: t('ideaFoundry.wizard.weight.description'),
      tone: 'amber',
    },
    {
      title: t('ideaFoundry.rail.team'),
      icon: Users,
      description: t('ideaFoundry.wizard.team.description'),
      tone: 'rose',
    },
  ], [t]);

  const selectedHome = useMemo(
    () => homes.find((home) => home.packageId === form.packageId) ?? null,
    [form.packageId, homes],
  );

  const titleValid = form.title.trim().length > 0;
  const descriptionValid = form.description.trim().length > 0;
  const frontOfficeValid = form.frontOffice.trim().length > 0;
  const backOfficeValid = form.backOffice.trim().length > 0;
  const isExistingHome = form.targetKind === 'existing-package';
  const packageValid = !isExistingHome || Boolean(form.packageId?.trim());
  const homeValid = packageValid;
  const surfacesValid = frontOfficeValid && backOfficeValid;
  const peopleValid = Boolean(form.decisionMaker);
  const modelsValid = form.models.length > 0;
  const teamValid = peopleValid && modelsValid;
  const peopleError = teamTouched && !peopleValid ? t('ideaFoundry.team.decisionMakerRequired') : null;
  const modelsError = teamTouched && !modelsValid ? t('ideaFoundry.team.modelRequired') : null;
  const packageError = homeTouched && isExistingHome && !packageValid && homes.length > 0
    ? t('ideaFoundry.wizard.package.required')
    : null;

  const applyTargetKind = (value: string) => {
    const nextKind = value as IdeaTargetKind;
    setForm((prev) => ({
      ...prev,
      targetKind: nextKind,
      packageId: nextKind === 'existing-package' ? prev.packageId : null,
      packageTitle: nextKind === 'existing-package' ? prev.packageTitle : null,
      sectionKey: nextKind === 'existing-package' ? prev.sectionKey : null,
      sectionTitle: nextKind === 'existing-package' ? prev.sectionTitle : null,
    }));
  };

  const applyPackageId = (packageId: string) => {
    const home = homes.find((item) => item.packageId === packageId) ?? null;
    const whole = home?.sections.find((section) => section.key === IDEA_WHOLE_PACKAGE_SECTION_KEY)
      ?? { key: IDEA_WHOLE_PACKAGE_SECTION_KEY, title: 'Whole package' };
    setForm((prev) => ({
      ...prev,
      packageId: home?.packageId ?? null,
      packageTitle: home?.displayName ?? null,
      sectionKey: home ? whole.key : null,
      sectionTitle: home ? whole.title : null,
    }));
  };

  const handleNext = (): boolean => {
    if (step === 0) {
      if (!titleValid || !descriptionValid) {
        setRefusedStep(0);
        return false;
      }
    }
    if (step === 1) {
      setHomeTouched(true);
      if (!homeValid) {
        return false;
      }
    }
    if (step === 2) {
      if (!surfacesValid) {
        setRefusedStep(2);
        return false;
      }
    }
    setRefusedStep(null);
    onClearError?.();
    return true;
  };

  const handleSubmit = () => {
    setHomeTouched(true);
    if (!titleValid || !descriptionValid) {
      setRefusedStep(0);
      setStep(0);
      return;
    }
    if (!homeValid) {
      setStep(1);
      return;
    }
    if (!surfacesValid) {
      setRefusedStep(2);
      setStep(2);
      return;
    }
    setTeamTouched(true);
    if (!form.decisionMaker || !teamValid) {
      setStep(4);
      return;
    }
    const existing = form.targetKind === 'existing-package';
    onCreate({
      title: form.title.trim(),
      description: form.description.trim(),
      icon: existing ? (selectedHome?.icon ?? DEFAULT_IDEA_ICON) : (form.icon?.trim() || DEFAULT_IDEA_ICON),
      importance: form.importance,
      scale: form.scale,
      maturity: mode === 'reconfigure' ? form.maturity : DEFAULT_IDEA_MATURITY,
      targetKind: form.targetKind,
      packageId: existing ? form.packageId : null,
      packageTitle: existing ? (selectedHome?.displayName ?? form.packageTitle) : null,
      sectionKey: existing ? (form.sectionKey ?? IDEA_WHOLE_PACKAGE_SECTION_KEY) : null,
      sectionTitle: existing ? (form.sectionTitle ?? 'Whole package') : null,
      frontOffice: form.frontOffice.trim(),
      backOffice: form.backOffice.trim(),
      note: null,
      decisionMaker: form.decisionMaker,
      collaborators: form.collaborators.filter((person) => person.userId !== form.decisionMaker?.userId),
      models: form.models,
    });
  };

  if (!open) return null;

  const refusedMessage = refusedStep === 0 && step === 0 && !(titleValid && descriptionValid)
    ? t('ideaFoundry.wizard.spark.required')
    : refusedStep === 2 && step === 2 && !surfacesValid
      ? t('ideaFoundry.wizard.surfaces.required')
      : null;
  const displayError = refusedMessage ?? error;
  const fillBodyStep = step === 0 || step === 2 || step === 4;
  const isReconfigure = mode === 'reconfigure';
  const wizardTitle = t(isReconfigure ? 'ideaFoundry.wizard.reconfigure' : 'ideaFoundry.wizard.register');

  return (
    <StepWizardShell
      size="maximized"
      title={wizardTitle}
      titleIcon={Lightbulb}
      steps={wizardSteps}
      step={step}
      onStepChange={(nextStep) => {
        setRefusedStep(null);
        onClearError?.();
        setStep(nextStep);
      }}
      onClose={onClose}
      isBusy={isSaving}
      onNext={handleNext}
      finalStepAction={{
        label: wizardTitle,
        icon: <Check className="h-3.5 w-3.5" />,
        disabled: isSaving,
        onClick: handleSubmit,
      }}
      bodyInnerClassName={fillBodyStep ? 'max-lg:!overflow-auto lg:!overflow-hidden' : '!overflow-auto'}
    >
      <div className={fillBodyStep ? 'flex h-full min-h-0 flex-1 flex-col' : 'flex flex-col gap-1'}>
        {step !== 0 && displayError ? (
          <div role="alert" className="mb-3 shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <bdi>{displayError}</bdi>
          </div>
        ) : null}

        {step === 0 ? (
          <AiFieldAssistSectionProvider
            sectionTitle={t('ideaFoundry.view.spark')}
            sectionDescription={t('ideaFoundry.wizard.spark.description')}
            neighborFields={sparkNeighborFields}
          >
            <DialogBand tone="muted" className="-mt-[15px]">
              <AiAssistFormField
                label={t('ideaFoundry.sort.title')}
                required
                layout="side"
                invalid={!titleValid}
                hint={t('ideaFoundry.wizard.title.hint')}
                className="min-w-0 w-full flex-1"
                fieldKind="singleLine"
                getValue={() => form.title}
                onApplyValue={(next) => setForm((prev) => ({ ...prev, title: next }))}
              >
                <UiInput
                  size="sm"
                  value={form.title}
                  onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
                  placeholder={t('ideaFoundry.view.titlePlaceholder')}
                  ariaLabel={t('ideaFoundry.view.titleAria')}
                  autoDir
                  aiAutocomplete
                  fieldLabel={t('ideaFoundry.sort.title')}
                />
              </AiAssistFormField>
            </DialogBand>
            {displayError ? (
              <div role="alert" className="mt-3 shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <bdi>{displayError}</bdi>
              </div>
            ) : null}
            <AiAssistFormField
              label={t('ideaFoundry.wizard.description')}
              required
              invalid={!descriptionValid}
              hint={t('ideaFoundry.wizard.description.hint')}
              className="mt-3 flex min-h-[28rem] flex-1 flex-col lg:min-h-0"
              fieldKind="multiline"
              getValue={() => form.description}
              onApplyValue={(next) => setForm((prev) => ({ ...prev, description: next }))}
            >
              <DesignerMarkdownEditorField
                editorHeight="100%"
                value={form.description}
                onChange={(next) => setForm((prev) => ({ ...prev, description: next }))}
                placeholder={t('ideaFoundry.view.sparkPlaceholder')}
                ariaLabel={t('ideaFoundry.wizard.description.aria')}
                isRequired
                className="min-h-0 flex-1"
                fieldLabel={t('ideaFoundry.wizard.description')}
                {...markdownToolbarProps('standard')}
              />
            </AiAssistFormField>
          </AiFieldAssistSectionProvider>
        ) : null}

        {step === 1 ? (
          <div className="flex flex-col gap-1">
            <UiOptionCardGroup
              value={form.targetKind}
              onChange={applyTargetKind}
              options={toOptionCards(IDEA_TARGET_KIND_OPTIONS.filter((option) => option.value === 'new-package'), t)}
              ariaLabel={t('ideaFoundry.home.newPackage')}
              columns={1}
              className="w-full"
            />
            {!isExistingHome ? (
              <div className="mt-3">
                <IdeaIconPickerField
                  value={form.icon ?? null}
                  onChange={(icon) => setForm((prev) => ({ ...prev, icon }))}
                />
              </div>
            ) : null}
            <div role="separator" className="my-2 border-t border-border-subtle" />
            <UiOptionCardGroup
              value={form.targetKind}
              onChange={applyTargetKind}
              options={toOptionCards(IDEA_TARGET_KIND_OPTIONS.filter((option) => option.value === 'existing-package'), t)}
              ariaLabel={t('ideaFoundry.home.existingPackage')}
              columns={1}
              className="w-full"
            />
            <FormSection
              title={t(isExistingHome ? 'ideaFoundry.wizard.package.existing' : 'ideaFoundry.wizard.package')}
              divided
              hint={t('ideaFoundry.wizard.package.hint')}
            >
              {homesLoading && homes.length === 0 ? (
                <p role="status" className={cn('text-sm', TEXT_MUTED_CLASS)}>{t('ideaFoundry.wizard.package.loading')}</p>
              ) : homesLoadError && homes.length === 0 ? (
                <QueryErrorPanel message={homesLoadError} onRetry={onRetryHomes} isRetrying={homesRetrying} />
              ) : homes.length === 0 ? (
                <p className={cn('text-sm', TEXT_MUTED_CLASS)}>{t('ideaFoundry.wizard.package.empty')}</p>
              ) : (
              <UiOptionCardGroup
                value={form.packageId ?? ''}
                onChange={applyPackageId}
                options={homes.map((home) => ({
                  value: home.packageId,
                  title: <bdi>{home.displayName}</bdi>,
                  icon: home.icon
                    ? ({ className }: { className?: string }) => (
                      <NavigationIcon iconRef={home.icon ?? ''} className={className} />
                    )
                    : Package,
                }))}
                ariaLabel={t('ideaFoundry.wizard.package.existing')}
                density="compact"
                columns="auto"
                disabled={!isExistingHome}
              />
              )}
              {packageError ? (
                <p className={FORM_FIELD_ERROR_CLASS}>{packageError}</p>
              ) : null}
            </FormSection>
          </div>
        ) : null}

        {step === 2 ? (
          <AiFieldAssistSectionProvider
            sectionTitle={t('ideaFoundry.wizard.surfaces')}
            sectionDescription={t('ideaFoundry.wizard.surfaces.description')}
            neighborFields={surfaceNeighborFields}
          >
            <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
              <AiAssistFormField
                label={t('ideaFoundry.view.frontOffice')}
                required
                invalid={!frontOfficeValid}
                hint={t('ideaFoundry.wizard.frontOffice.hint')}
                className="flex min-h-[28rem] flex-1 flex-col lg:min-h-0"
                fieldKind="multiline"
                getValue={() => form.frontOffice}
                onApplyValue={(next) => setForm((prev) => ({ ...prev, frontOffice: next }))}
              >
                <DesignerMarkdownEditorField
                  editorHeight="100%"
                  value={form.frontOffice}
                  onChange={(next) => setForm((prev) => ({ ...prev, frontOffice: next }))}
                  placeholder={t('ideaFoundry.view.frontOfficePlaceholder')}
                  ariaLabel={t('ideaFoundry.view.frontOffice')}
                  isRequired
                  className="min-h-0 flex-1"
                  fieldLabel={t('ideaFoundry.view.frontOffice')}
                  {...markdownToolbarProps('standard')}
                />
              </AiAssistFormField>
              <AiAssistFormField
                label={t('ideaFoundry.view.backOffice')}
                required
                invalid={!backOfficeValid}
                hint={t('ideaFoundry.wizard.backOffice.hint')}
                className="flex min-h-[28rem] flex-1 flex-col lg:min-h-0"
                fieldKind="multiline"
                getValue={() => form.backOffice}
                onApplyValue={(next) => setForm((prev) => ({ ...prev, backOffice: next }))}
              >
                <DesignerMarkdownEditorField
                  editorHeight="100%"
                  value={form.backOffice}
                  onChange={(next) => setForm((prev) => ({ ...prev, backOffice: next }))}
                  placeholder={t('ideaFoundry.view.backOfficePlaceholder')}
                  ariaLabel={t('ideaFoundry.view.backOffice')}
                  isRequired
                  className="min-h-0 flex-1"
                  fieldLabel={t('ideaFoundry.view.backOffice')}
                  {...markdownToolbarProps('standard')}
                />
              </AiAssistFormField>
            </div>
          </AiFieldAssistSectionProvider>
        ) : null}

        {step === 3 ? (
          <div className="flex flex-col gap-1">
            <FormSection
              title={t('ideaFoundry.filter.importance')}
              hint={t('ideaFoundry.wizard.importance.hint')}
            >
              <UiOptionCardGroup
                value={form.importance}
                onChange={(value) => setForm((prev) => ({ ...prev, importance: value as IdeaImportance }))}
                options={toOptionCards(IDEA_IMPORTANCE_OPTIONS, t)}
                ariaLabel={t('ideaFoundry.filter.importance')}
                columns={cardColumns}
              />
            </FormSection>
            <FormSection
              title={t('ideaFoundry.filter.scale')}
              divided
              hint={t('ideaFoundry.wizard.scale.hint')}
            >
              <UiOptionCardGroup
                value={form.scale}
                onChange={(value) => setForm((prev) => ({ ...prev, scale: value as IdeaScale }))}
                options={toOptionCards(IDEA_SCALE_OPTIONS, t)}
                ariaLabel={t('ideaFoundry.filter.scale')}
                columns={cardColumns}
              />
            </FormSection>
          </div>
        ) : null}

        {step === 4 ? (
          <IdeaTeamStep
            decisionMaker={form.decisionMaker}
            collaborators={form.collaborators}
            models={form.models}
            availableModels={availableModels}
            modelsLoading={modelsLoading}
            modelsLoadError={modelsLoadError}
            onRetryModels={onRetryModels}
            modelsRetrying={modelsRetrying}
            peopleError={peopleError}
            modelsError={modelsError}
            onChangeDecisionMaker={(person) => {
              setForm((prev) => {
                const previous = prev.decisionMaker;
                const collaborators = prev.collaborators.filter((item) => item.userId !== person.userId);
                if (previous && previous.userId !== person.userId) {
                  collaborators.unshift(previous);
                }
                return { ...prev, decisionMaker: person, collaborators };
              });
            }}
            onAddCollaborators={(people) => {
              setForm((prev) => {
                const seen = new Set([
                  prev.decisionMaker?.userId,
                  ...prev.collaborators.map((item) => item.userId),
                ]);
                const next = [...prev.collaborators];
                for (const person of people) {
                  if (seen.has(person.userId)) continue;
                  seen.add(person.userId);
                  next.push(person);
                }
                return { ...prev, collaborators: next };
              });
            }}
            onRemoveCollaborator={(userId) => {
              setForm((prev) => ({
                ...prev,
                collaborators: prev.collaborators.filter((person) => person.userId !== userId),
              }));
            }}
            onMakeDecisionMaker={(person) => {
              setForm((prev) => {
                const previous = prev.decisionMaker;
                return {
                  ...prev,
                  decisionMaker: person,
                  collaborators: [
                    ...(previous && previous.userId !== person.userId ? [previous] : []),
                    ...prev.collaborators.filter((item) => item.userId !== person.userId),
                  ],
                };
              });
            }}
            onAddModels={(picked) => {
              setForm((prev) => {
                const seen = new Set(prev.models.map((item) => item.id));
                const extra = picked.filter((model) => !seen.has(model.id));
                if (extra.length === 0) return prev;
                return { ...prev, models: [...prev.models, ...extra] };
              });
            }}
            onRemoveModel={(modelId) => {
              setForm((prev) => {
                if (prev.models.length <= 1) return prev;
                if (prev.models[0]?.id === modelId) return prev;
                return { ...prev, models: prev.models.filter((model) => model.id !== modelId) };
              });
            }}
            onMakeLeadModel={(model) => {
              setForm((prev) => ({ ...prev, models: withLeadModel(prev.models, model) }));
            }}
          />
        ) : null}
      </div>
    </StepWizardShell>
  );
};
