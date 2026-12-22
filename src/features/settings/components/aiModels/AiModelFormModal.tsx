import React, { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

import { Ban, BrainCircuit, Check, ChevronDown, Layers, Plus, Save } from 'lucide-react';

import { FormSection, UiInput, UiSelect, UiTextarea } from '../../../../shared/ui';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  AI_PROVIDER_OPTIONS,
  EMPTY_AI_MODEL_CAPABILITIES,
  getAiProviderLabel,
  resolveAiProviderHostKind,
  resolveEffectiveModelBaseUrl,
  resolveModelContextWindowTokens,
  resolveSuggestedModelCapabilities,
} from '../../../../shared/api/contracts/ai/constants';
import {
  AI_MODEL_PROFILE_RANGES,
  AI_MODEL_TIERS,
  AI_STRUCTURED_OUTPUT_MODES,
  defaultAiModelProfile,
  type AiModelProfile,
} from '../../../../shared/api/contracts/ai/modelProfile';

import { resolveEffectiveRequestParams, sanitizeRequestParams } from '../../../../core/ai/providers/modelRequestParams';
import { AiModelCapabilityToggleBadges } from '../../../../shared/lib/aiModelCapabilityDisplay';
import type {
  AiModelCapabilities,
  AiModelEntry,
  AiProviderKind,
  AiRemoteModelSummary,
} from '../../../../shared/api/contracts/ai/types';
import { useAiProviderRemoteModelsQuery } from '../../../../shared/api/queries/aiModels';

import { FieldFeedbackShell } from '../../../../shared/ui/fieldFeedback';
import { resolveHeroUiFieldBorderClass } from '../../../../shared/ui/surfaceClasses';

import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';

import {
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../../shared/ui/neutralTones';
import { UiSegmentedControl } from '../../../../shared/ui/UiSegmentedControl';
import { cn } from '../../../../lib/utils';

import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SettingsDisabledFieldset,
  SettingsField,
  SETTINGS_TEXT_LINK_BUTTON_CLASS,
} from '../form/SettingsFormPrimitives';

import {

  PROVIDER_BADGE_CLASS,

  providerRequiresAzureFields,

  providerSupportsRemoteModelList,

} from './constants';

import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';
import { AiModelPickerModal } from './AiModelPickerModal';
import { modelEndpointHint } from './aiProviderText';
import type { AiModelFormErrorField } from './useAiModelsSection';
import {
  DEFAULT_AI_COST_CURRENCY,
  type AiModelPricing,
} from '../../../../shared/api/contracts/ai/aiCost';

const PRICE_FIELDS = ['inputPerMillion', 'cachedInputPerMillion', 'outputPerMillion'] as const;

/** OpenRouter lists prices per token (USD); Settings stores them per 1M tokens. */
const pricingFromRemoteModel = (remote?: AiRemoteModelSummary): AiModelPricing | undefined => {
  const perMillion = (value?: string): number | undefined => {
    const perToken = value === undefined ? Number.NaN : Number(value);
    return Number.isFinite(perToken) && perToken >= 0 ? Math.round(perToken * 1_000_000 * 1_000_000) / 1_000_000 : undefined;
  };
  const inputPerMillion = perMillion(remote?.pricingPrompt);
  const outputPerMillion = perMillion(remote?.pricingCompletion);
  if (inputPerMillion === undefined && outputPerMillion === undefined) return undefined;
  return { inputPerMillion, outputPerMillion, currency: 'USD' };
};



type AiModelFormModalProps = {

  open: boolean;

  mode: 'create' | 'edit';

  form: AiModelEntry;

  configuredProviderKinds?: AiProviderKind[];

  providerBaseUrl?: string;

  formError: string | null;
  /** Where the message belongs: beside the model field, or among the advanced options. */
  formErrorField?: AiModelFormErrorField;

  isSaving: boolean;

  onClose: () => void;

  onSubmit: () => void;

  onFormChange: (next: AiModelEntry) => void;

};



/** The server names these fields in its own (untranslated) reasons; they live under the advanced options. */
const ADVANCED_FIELD_REASON = /Deployment name|API version|Request parameters/i;

type RequestParamsIssue = 'settings.ai.modelForm.jsonObject' | 'settings.ai.modelForm.jsonInvalid';



export const AiModelFormModal: React.FC<AiModelFormModalProps> = ({

  open,

  mode,

  form,

  configuredProviderKinds = [],

  providerBaseUrl,

  formError,
  formErrorField,
  isSaving,

  onClose,

  onSubmit,

  onFormChange,

}) => {

  const t = useSettingsFormT();
  const showAzureFields = providerRequiresAzureFields(form.provider);

  const endpointHint = modelEndpointHint(t, form.provider, form.baseUrl, providerBaseUrl);

  const providerLabel = getAiProviderLabel(form.provider, form.providerLabel);

  const remoteModelsSupported = providerSupportsRemoteModelList(form.provider);

  const remoteModelsQuery = useAiProviderRemoteModelsQuery(form.provider, open && remoteModelsSupported);

  const remoteModels = remoteModelsQuery.data ?? [];
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelValidationAttempted, setModelValidationAttempted] = useState(false);
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);

  const applyModelSelection = (modelId: string, remote?: AiRemoteModelSummary) => {
    const trimmed = modelId.trim();
    if (!trimmed) return;

    setModelValidationAttempted(false);
    onFormChange({
      ...form,
      modelId: trimmed,
      capabilities: resolveSuggestedModelCapabilities(trimmed),
      contextWindowTokens: remote?.contextLength
        ?? resolveModelContextWindowTokens(trimmed, undefined),
      // #31 decision 28 — a listed model that carries its price (OpenRouter) fills the price in.
      pricing: pricingFromRemoteModel(remote) ?? form.pricing,
    });
  };

  const handleProviderChange = (provider: AiProviderKind) => {
    onFormChange({
      ...form,
      provider,
      providerLabel: getAiProviderLabel(provider),
      modelId: '',
      baseUrl: '',
      deploymentName: '',
      apiVersion: '',
      capabilities: { ...EMPTY_AI_MODEL_CAPABILITIES },
      contextWindowTokens: undefined,
    });
  };

  const [requestParamsInput, setRequestParamsInput] = useState('');

  const [requestParamsError, setRequestParamsError] = useState<RequestParamsIssue | null>(null);

  useEffect(() => {

    if (!open) return;

    const effective = resolveEffectiveRequestParams(form);

    setRequestParamsInput(

      effective && Object.keys(effective).length > 0

        ? JSON.stringify(effective, null, 2)

        : '',

    );

    setRequestParamsError(null);

  }, [open, form.id, form.requestParams, form.maxOutputTokens, form.temperatureDefault, form.modelId]);

  useEffect(() => {
    if (open) return;
    setModelPickerOpen(false);
    setModelValidationAttempted(false);
    setMoreOptionsOpen(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const hasOptionalConnection = Boolean(
      form.baseUrl?.trim()
      || form.deploymentName?.trim()
      || form.apiVersion?.trim(),
    );
    const hasCustomTimeout = form.timeoutMs !== undefined && form.timeoutMs !== 60000;
    const hasSavedRequestParams = Boolean(
      form.requestParams && Object.keys(form.requestParams).length > 0,
    );
    const hasSavedProfile = Boolean(form.profile && Object.keys(form.profile).length > 0);

    if (mode === 'edit' && (hasOptionalConnection || hasCustomTimeout || hasSavedRequestParams || hasSavedProfile)) {
      setMoreOptionsOpen(true);
    }
  }, [open, mode, form.id, form.baseUrl, form.deploymentName, form.apiVersion, form.timeoutMs, form.requestParams, form.profile]);

  useEffect(() => {
    if (!formError) return;
    if (formErrorField === 'advanced' || ADVANCED_FIELD_REASON.test(formError)) {
      setMoreOptionsOpen(true);
    }
  }, [formError, formErrorField]);

  useEffect(() => {
    if (requestParamsError) {
      setMoreOptionsOpen(true);
    }
  }, [requestParamsError]);

  if (!open) return null;



  const fieldsDisabled = !form.enabled;

  const hasSelectedModel = Boolean(form.modelId.trim());
  const modelFieldError = formErrorField === 'model' ? formError : null;
  const modelFieldErrorMessage = !hasSelectedModel
    ? t('settings.ai.modelForm.modelRequired')
    : modelFieldError ?? undefined;
  const showModelFieldInvalid = Boolean(
    modelFieldErrorMessage
    && (modelValidationAttempted || modelFieldError),
  );

  const handlePrimarySubmit = () => {
    if (!hasSelectedModel) {
      flushSync(() => setModelValidationAttempted(true));
    }
    onSubmit();
  };



  // #31 A5 — an empty profile field takes the default of the model's host (cloud or local).
  const profileDefaults = defaultAiModelProfile(resolveAiProviderHostKind(
    form.provider,
    resolveEffectiveModelBaseUrl(form.provider, form.baseUrl, providerBaseUrl),
  ) === 'local');
  const updateProfile = (patch: Partial<AiModelProfile>) => {
    const next: AiModelProfile = { ...form.profile, ...patch };
    (Object.keys(next) as Array<keyof AiModelProfile>).forEach((key) => {
      if (next[key] === undefined) delete next[key];
    });
    onFormChange({ ...form, profile: Object.keys(next).length > 0 ? next : undefined });
  };
  const readPrice = (value: string): number | undefined => {
    if (value.trim() === '') return undefined;
    const price = Number(value);
    return Number.isFinite(price) && price >= 0 ? price : undefined;
  };

  const updatePricing = (patch: Partial<AiModelPricing>) => {
    const next: AiModelPricing = { ...form.pricing, ...patch };
    const hasAny = Object.values(next).some((value) => value !== undefined && value !== '');
    onFormChange({ ...form, pricing: hasAny ? next : undefined });
  };

  const readWholeNumber = (value: string): number | undefined => (
    value.trim() === '' ? undefined : Math.floor(Number(value))
  );

  const updateCapability = (key: keyof AiModelCapabilities, checked: boolean) => {

    onFormChange({

      ...form,

      capabilities: {

        ...form.capabilities,

        [key]: checked,

      },

    });

  };



  const handleRequestParamsChange = (value: string) => {

    setRequestParamsInput(value);

    const trimmed = value.trim();

    if (!trimmed) {

      setRequestParamsError(null);

      onFormChange({ ...form, requestParams: undefined });

      return;

    }



    try {

      const parsed = JSON.parse(trimmed) as unknown;

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {

        setRequestParamsError('settings.ai.modelForm.jsonObject');

        return;

      }

      setRequestParamsError(null);

      const sanitized = sanitizeRequestParams(form.modelId, parsed as Record<string, unknown>);
      onFormChange({ ...form, requestParams: sanitized });

    } catch {

      setRequestParamsError('settings.ai.modelForm.jsonInvalid');

    }

  };



  const combinedFormError = (modelFieldError ? null : formError)
    ?? (requestParamsError ? t(requestParamsError) : null);
  const title = mode === 'create'
    ? t('settings.ai.modelForm.createTitle')
    : t('settings.ai.modelForm.editTitle');



  return (

    <CreateEditModalShell

      size="3xl"

      title={(
        <SettingsDialogTitle icon={<BrainCircuit className="h-4 w-4 text-violet-600" />}>{title}</SettingsDialogTitle>
      )}
      ariaLabel={title}
      {...settingsDialogCloseProps(isSaving, onClose)}
      closeOnEscape={false}

      subtitle={(

        <div className="flex flex-wrap items-center justify-between gap-3">

          <div className="flex min-w-0 flex-wrap items-center gap-2">

            <span className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.ai.modelForm.provider')}</span>

            <span className={cn(

              'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold',
              PROVIDER_BADGE_CLASS,

            )}

            >

              <bdi>{providerLabel}</bdi>
            </span>

          </div>



          <UiSegmentedControl
            ariaLabel={t('settings.ai.modelForm.availability')}
            visualMode="icon-label"
            selectedKey={form.enabled ? 'enabled' : 'disabled'}
            onSelectionChange={(key) => onFormChange({ ...form, enabled: key === 'enabled' })}
            items={[
              {
                id: 'enabled',
                label: t('settings.ui.enabled'),
                icon: Check,
                className: 'data-[selected]:text-emerald-700',
              },
              {
                id: 'disabled',
                label: t('settings.ui.disabled'),
                icon: Ban,
                className: 'data-[selected]:text-rose-700',
              },
            ]}
          />

        </div>

      )}

      footer={(

        <>

          <SettingsDialogCancelButton onClick={onClose} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={handlePrimarySubmit}
            isBusy={isSaving}
            disabled={Boolean(requestParamsError)}
            icon={mode === 'create'
              ? <Plus className="h-3.5 w-3.5" aria-hidden />
              : <Save className="h-3.5 w-3.5" aria-hidden />}
            label={t(mode === 'create' ? 'actions.create' : 'actions.save')}
          />

        </>

      )}

    >

      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>

        <SettingsDialogError message={combinedFormError} />



        <SettingsDisabledFieldset disabled={fieldsDisabled}>

          {mode === 'create' ? (
            configuredProviderKinds.length === 0 ? (
              <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('settings.ai.modelForm.providerFirst')}</p>
            ) : (
              <SettingsField label={t('settings.ai.modelForm.provider')}>
                <UiSelect
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  value={form.provider}
                  ariaLabel={t('settings.ai.modelForm.provider')}
                  onChange={(event) => handleProviderChange(event.target.value as AiProviderKind)}
                >
                  {AI_PROVIDER_OPTIONS.filter((option) => configuredProviderKinds.includes(option.value)).map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </UiSelect>
              </SettingsField>
            )
          ) : null}

          <SettingsField
            label={t('settings.ai.modelColumn')}
            hint={t('settings.ai.modelForm.modelHint')}
            className="overflow-visible"
          >
            <FieldFeedbackShell
              isInvalid={showModelFieldInvalid}
              errorMessage={showModelFieldInvalid ? modelFieldErrorMessage : undefined}
              placement="overlay"
              overlayPortal
              overlaySide="below"
            >
              <button
                type="button"
                disabled={fieldsDisabled}
                aria-label={`${t('settings.ai.modelColumn')}: ${hasSelectedModel ? form.modelId : t('settings.ai.modelForm.chooseModel')}`}
                aria-haspopup="dialog"
                onClick={() => setModelPickerOpen(true)}
                className={cn(
                  SETTINGS_CONTROL_CLASS,
                  'flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start transition-colors',
                  SURFACE_BG_CLASS,
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-100',
                  'disabled:pointer-events-none disabled:opacity-60',
                  resolveHeroUiFieldBorderClass(showModelFieldInvalid),
                )}
              >
                <span className={cn('min-w-0 truncate font-mono text-sm', hasSelectedModel ? TEXT_STRONG_CLASS : TEXT_SUBTLE_CLASS)}>
                  {hasSelectedModel ? <bdi>{form.modelId}</bdi> : t('settings.ai.modelForm.chooseModel')}
                </span>
                <Layers className={cn('h-4 w-4 shrink-0', TEXT_SUBTLE_CLASS)} aria-hidden />
              </button>
            </FieldFeedbackShell>

            {hasSelectedModel ? (
              <AiModelCapabilityToggleBadges
                capabilities={form.capabilities}
                disabled={fieldsDisabled}
                t={t}
                onToggle={(key, checked) => updateCapability(key, checked)}
              />
            ) : null}

          </SettingsField>

          <AiModelPickerModal
            open={modelPickerOpen}
            provider={form.provider}
            selectedModelId={form.modelId}
            remoteModels={remoteModels}
            isLoading={remoteModelsSupported && remoteModelsQuery.isFetching}
            remoteListFailed={remoteModelsSupported && remoteModelsQuery.isError}
            onClose={() => setModelPickerOpen(false)}
            onSelect={applyModelSelection}
          />

          <div className="flex justify-start ps-[4px]">
            <button
              type="button"
              disabled={fieldsDisabled}
              onClick={() => setMoreOptionsOpen((open) => !open)}
              aria-expanded={moreOptionsOpen}
              className={SETTINGS_TEXT_LINK_BUTTON_CLASS}
            >
              <span>
                {t(moreOptionsOpen ? 'settings.ui.hideAdvanced' : 'settings.ui.showAdvanced')}
              </span>
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 shrink-0 text-sky-600 transition-transform',
                  moreOptionsOpen && 'rotate-180',
                )}
                aria-hidden
              />
            </button>
          </div>

          {moreOptionsOpen ? (
            <>
          <FormSection
            title={t('settings.ai.connection')}
            divided
            hint={t('settings.ai.modelForm.connectionHint')}
          >

            <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>

              <SettingsField label={t('settings.ai.modelForm.endpointUrl')} hint={endpointHint} className="md:col-span-2">

                <UiInput

                  dir="ltr"

                  size="sm"

                  autoDir={false}

                  value={form.baseUrl || ''}
                  ariaLabel={t('settings.ai.modelForm.endpointUrl')}
                  onChange={(event) => onFormChange({ ...form, baseUrl: event.target.value })}

                  className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}

                />

              </SettingsField>



              {showAzureFields ? (

                <>

                  <SettingsField label={t('settings.ai.modelForm.deploymentName')}>

                    <UiInput

                      dir="ltr"

                      size="sm"

                      className={SETTINGS_CONTROL_CLASS}

                      autoDir={false}

                      value={form.deploymentName || ''}
                      ariaLabel={t('settings.ai.modelForm.deploymentName')}
                      onChange={(event) => onFormChange({ ...form, deploymentName: event.target.value })}

                    />

                  </SettingsField>

                  <SettingsField label={t('settings.ai.modelForm.apiVersion')}>

                    <UiInput

                      dir="ltr"

                      size="sm"

                      className={SETTINGS_CONTROL_CLASS}

                      autoDir={false}

                      value={form.apiVersion || ''}
                      ariaLabel={t('settings.ai.modelForm.apiVersion')}
                      onChange={(event) => onFormChange({ ...form, apiVersion: event.target.value })}

                      placeholder="2024-02-15-preview"

                    />

                  </SettingsField>

                </>

              ) : null}

              <SettingsField label={t('settings.ai.modelForm.timeout')} hint={t('settings.ai.modelForm.timeoutHint')}>

                <UiInput

                  size="sm"

                  className={SETTINGS_CONTROL_CLASS}

                  type="number"

                  value={form.timeoutMs ?? ''}
                  ariaLabel={t('settings.ai.modelForm.timeout')}
                  onChange={(event) => onFormChange({

                    ...form,

                    timeoutMs: event.target.value ? Number(event.target.value) : undefined,

                  })}

                  placeholder="60000"

                />

              </SettingsField>

            </div>

          </FormSection>



          <FormSection
            title={t('settings.aiModels.profile.title')}
            divided
            hint={t('settings.aiModels.profile.description')}
          >
            <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
              <SettingsField label={t('settings.aiModels.profile.contextWindowTokens.label')} hint={t('settings.aiModels.profile.contextWindowTokens.hint')}>
                <UiInput
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  type="number"
                  min={AI_MODEL_PROFILE_RANGES.contextWindowTokens.min}
                  max={AI_MODEL_PROFILE_RANGES.contextWindowTokens.max}
                  value={form.contextWindowTokens ?? ''}
                  placeholder={String(profileDefaults.contextWindowTokens)}
                  ariaLabel={t('settings.aiModels.profile.contextWindowTokens.label')}
                  onChange={(event) => onFormChange({ ...form, contextWindowTokens: readWholeNumber(event.target.value) })}
                />
              </SettingsField>
              <SettingsField label={t('settings.aiModels.profile.maxToolsPerTurn.label')} hint={t('settings.aiModels.profile.maxToolsPerTurn.hint')}>
                <UiInput
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  type="number"
                  min={AI_MODEL_PROFILE_RANGES.maxToolsPerTurn.min}
                  max={AI_MODEL_PROFILE_RANGES.maxToolsPerTurn.max}
                  value={form.profile?.maxToolsPerTurn ?? ''}
                  placeholder={String(profileDefaults.maxToolsPerTurn)}
                  ariaLabel={t('settings.aiModels.profile.maxToolsPerTurn.label')}
                  onChange={(event) => updateProfile({ maxToolsPerTurn: readWholeNumber(event.target.value) })}
                />
              </SettingsField>
              <SettingsField label={t('settings.aiModels.profile.structuredOutput.label')} hint={t('settings.aiModels.profile.structuredOutput.hint')}>
                <UiSelect
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  value={form.profile?.structuredOutput ?? ''}
                  ariaLabel={t('settings.aiModels.profile.structuredOutput.label')}
                  onChange={(event) => updateProfile({
                    structuredOutput: (event.target.value || undefined) as AiModelProfile['structuredOutput'],
                  })}
                >
                  <option value="">
                    {t('settings.aiModels.profile.defaultOption').replace('{value}', t(`settings.aiModels.profile.structuredOutput.option.${profileDefaults.structuredOutput}`))}
                  </option>
                  {AI_STRUCTURED_OUTPUT_MODES.map((option) => (
                    <option key={option} value={option}>{t(`settings.aiModels.profile.structuredOutput.option.${option}`)}</option>
                  ))}
                </UiSelect>
              </SettingsField>
              <SettingsField label={t('settings.aiModels.profile.repairRounds.label')} hint={t('settings.aiModels.profile.repairRounds.hint')}>
                <UiSelect
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  value={form.profile?.repairRounds === undefined ? '' : String(form.profile.repairRounds)}
                  ariaLabel={t('settings.aiModels.profile.repairRounds.label')}
                  onChange={(event) => updateProfile({ repairRounds: readWholeNumber(event.target.value) })}
                >
                  <option value="">
                    {t('settings.aiModels.profile.defaultOption').replace('{value}', String(profileDefaults.repairRounds))}
                  </option>
                  {[0, 1, 2, 3].map((rounds) => (
                    <option key={rounds} value={String(rounds)}>{String(rounds)}</option>
                  ))}
                </UiSelect>
              </SettingsField>
              <SettingsField label={t('settings.aiModels.profile.tier.label')} hint={t('settings.aiModels.profile.tier.hint')} className="md:col-span-2">
                <UiSelect
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  value={form.profile?.tier ?? ''}
                  ariaLabel={t('settings.aiModels.profile.tier.label')}
                  onChange={(event) => updateProfile({ tier: (event.target.value || undefined) as AiModelProfile['tier'] })}
                >
                  <option value="">
                    {t('settings.aiModels.profile.defaultOption').replace('{value}', t(`settings.aiModels.profile.tier.option.${profileDefaults.tier}`))}
                  </option>
                  {AI_MODEL_TIERS.map((option) => (
                    <option key={option} value={option}>{t(`settings.aiModels.profile.tier.option.${option}`)}</option>
                  ))}
                </UiSelect>
              </SettingsField>
            </div>
            <p className={cn('mt-2 text-xs', TEXT_MUTED_CLASS)}>{t('settings.aiModels.profile.toolParserNote')}</p>
          </FormSection>

          <FormSection
            title={t('settings.aiModels.pricing.title')}
            divided
            hint={t('settings.aiModels.pricing.description')}
          >
            <div className={cn('grid grid-cols-1 md:grid-cols-2', SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS)}>
              {PRICE_FIELDS.map((field) => (
                <SettingsField key={field} label={t(`settings.aiModels.pricing.${field}.label`)} hint={t(`settings.aiModels.pricing.${field}.hint`)}>
                  <UiInput
                    size="sm"
                    type="number"
                    className={SETTINGS_CONTROL_CLASS}
                    min={0}
                    value={form.pricing?.[field] ?? ''}
                    ariaLabel={t(`settings.aiModels.pricing.${field}.label`)}
                    onChange={(event) => updatePricing({ [field]: readPrice(event.target.value) })}
                  />
                </SettingsField>
              ))}
              <SettingsField label={t('settings.aiModels.pricing.currency.label')} hint={t('settings.aiModels.pricing.currency.hint')}>
                <UiInput
                  dir="ltr"
                  size="sm"
                  autoDir={false}
                  className={SETTINGS_CONTROL_CLASS}
                  maxLength={3}
                  value={form.pricing?.currency ?? ''}
                  placeholder={DEFAULT_AI_COST_CURRENCY}
                  ariaLabel={t('settings.aiModels.pricing.currency.label')}
                  onChange={(event) => updatePricing({ currency: event.target.value.trim().toUpperCase() || undefined })}
                />
              </SettingsField>
            </div>
          </FormSection>
          <FormSection
            title={t('settings.ai.modelForm.requestParams')}
            divided
            hint={t('settings.ai.modelForm.requestParamsHint')}
          >

            <SettingsField
              label={t('settings.ai.modelForm.requestBody')}
              hint={t('settings.ai.modelForm.requestBodyHint')}
              labelBand={false}
            >

              <UiTextarea

                dir="ltr"

                size="sm"

                autoDir={false}

                rows={8}

                value={requestParamsInput}
                ariaLabel={t('settings.ai.modelForm.requestBody')}
                disabled={fieldsDisabled}

                onChange={(event) => handleRequestParamsChange(event.target.value)}

                placeholder={'{\n  "max_completion_tokens": 4096\n}'}

                className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}

              />

            </SettingsField>

          </FormSection>
            </>
          ) : null}

        </SettingsDisabledFieldset>

      </div>

    </CreateEditModalShell>

  );

};


