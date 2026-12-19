import React, { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

import { Ban, Check, ChevronDown, Layers, Loader2, Plus, Save, X } from 'lucide-react';

import { UiInput, UiSelect, UiTextarea } from '../../../../shared/ui';
import { useCultureT } from '../../../../core/culture/CultureContext';
import {
  AI_PROVIDER_OPTIONS,
  EMPTY_AI_MODEL_CAPABILITIES,
  describeModelEndpointHint,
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

import { AppButton } from '../../../../shared/ui/AppButton';
import { FieldFeedbackShell } from '../../../../shared/ui/fieldFeedback';
import { resolveHeroUiFieldBorderClass } from '../../../../shared/ui/surfaceClasses';

import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';

import { cn } from '../../../../lib/utils';

import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SettingsDisabledFieldset,
  SettingsField,
  SettingsFormGroup,
  SETTINGS_TEXT_LINK_BUTTON_CLASS,
} from '../form/SettingsFormPrimitives';

import {

  PROVIDER_BADGE_CLASS,

  providerRequiresAzureFields,

  providerSupportsRemoteModelList,

} from './constants';

import { AiModelPickerModal } from './AiModelPickerModal';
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

  isSaving: boolean;

  onClose: () => void;

  onSubmit: () => void;

  onFormChange: (next: AiModelEntry) => void;

};



const AI_MODELS_SECTION_ID = 'ai-models' as const;

const MODEL_ID_REQUIRED_MESSAGE = 'Model ID is required.';

const MODEL_FIELD_VALIDATION_ERRORS = new Set([
  MODEL_ID_REQUIRED_MESSAGE,
  'Model ID must contain letters or numbers.',
]);

const ENABLED_SEGMENT_CLASS = (active: boolean) => cn(

  'inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none',

  active

    ? 'bg-emerald-50 text-emerald-700'

    : 'text-slate-500 hover:text-emerald-700',

);



const DISABLED_SEGMENT_CLASS = (active: boolean) => cn(

  'inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none',

  active

    ? 'bg-rose-50 text-rose-700'

    : 'text-slate-500 hover:text-rose-700',

);



export const AiModelFormModal: React.FC<AiModelFormModalProps> = ({

  open,

  mode,

  form,

  configuredProviderKinds = [],

  providerBaseUrl,

  formError,

  isSaving,

  onClose,

  onSubmit,

  onFormChange,

}) => {

  const t = useCultureT();
  const showAzureFields = providerRequiresAzureFields(form.provider);

  const endpointHint = describeModelEndpointHint(form.provider, form.baseUrl, providerBaseUrl);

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

  const [requestParamsError, setRequestParamsError] = useState<string | null>(null);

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
    if (
      formError.includes('Deployment name')
      || formError.includes('API version')
      || formError.includes('Request parameters')
      || formError.includes('Invalid JSON')
    ) {
      setMoreOptionsOpen(true);
    }
  }, [formError]);

  useEffect(() => {
    if (requestParamsError) {
      setMoreOptionsOpen(true);
    }
  }, [requestParamsError]);

  if (!open) return null;



  const fieldsDisabled = !form.enabled;

  const hasSelectedModel = Boolean(form.modelId.trim());
  const modelFieldErrorMessage = !hasSelectedModel
    ? MODEL_ID_REQUIRED_MESSAGE
    : formError && MODEL_FIELD_VALIDATION_ERRORS.has(formError)
      ? formError
      : undefined;
  const showModelFieldInvalid = Boolean(
    modelFieldErrorMessage
    && (modelValidationAttempted || (formError && MODEL_FIELD_VALIDATION_ERRORS.has(formError))),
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

        setRequestParamsError('Request parameters must be a JSON object.');

        return;

      }

      setRequestParamsError(null);

      const sanitized = sanitizeRequestParams(form.modelId, parsed as Record<string, unknown>);
      onFormChange({ ...form, requestParams: sanitized });

    } catch {

      setRequestParamsError('Invalid JSON.');

    }

  };



  const formErrorForBanner = formError && MODEL_FIELD_VALIDATION_ERRORS.has(formError)
    ? null
    : formError;
  const combinedFormError = formErrorForBanner ?? requestParamsError;



  return (

    <CreateEditModalShell

      size="3xl"

      title={mode === 'create' ? 'Create AI Model' : `Edit AI Model — ${form.modelId}`}

      onClose={onClose}

      closeOnEscape={false}

      subtitle={(

        <div className="flex flex-wrap items-center justify-between gap-3">

          <div className="flex min-w-0 flex-wrap items-center gap-2">

            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Provider</span>

            <span className={cn(

              'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold',

              PROVIDER_BADGE_CLASS,

            )}

            >

              {providerLabel}

            </span>

          </div>



          <div

            role="tablist"

            aria-label="Model availability"

            className="flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white p-1"

          >

            <button

              type="button"

              role="tab"

              aria-selected={form.enabled}

              className={ENABLED_SEGMENT_CLASS(form.enabled)}

              onClick={() => onFormChange({ ...form, enabled: true })}

            >

              <Check className="h-3 w-3 shrink-0" aria-hidden />

              Enabled

            </button>

            <button

              type="button"

              role="tab"

              aria-selected={!form.enabled}

              className={DISABLED_SEGMENT_CLASS(!form.enabled)}

              onClick={() => onFormChange({ ...form, enabled: false })}

            >

              <Ban className="h-3 w-3 shrink-0" aria-hidden />

              Disabled

            </button>

          </div>

        </div>

      )}

      footer={(

        <>

          <AppButton intent="cancel" onClick={onClose} disabled={isSaving}>

            <X className="h-3.5 w-3.5" />

            Cancel

          </AppButton>

          <AppButton intent="primary" onClick={handlePrimarySubmit} disabled={isSaving || Boolean(requestParamsError)}>

            {isSaving ? (

              <Loader2 className="h-3.5 w-3.5 animate-spin" />

            ) : mode === 'create' ? (

              <Plus className="h-3.5 w-3.5" />

            ) : (

              <Save className="h-3.5 w-3.5" />

            )}

            {isSaving ? 'Saving...' : mode === 'create' ? 'Create' : 'Save'}

          </AppButton>

        </>

      )}

    >

      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>

        {combinedFormError ? (

          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">

            {combinedFormError}

          </div>

        ) : null}



        <SettingsDisabledFieldset disabled={fieldsDisabled}>

          {mode === 'create' ? (
            configuredProviderKinds.length === 0 ? (
              <p className="text-xs text-slate-600">
                Add a provider first (toolbar → Add provider), then create models under it.
              </p>
            ) : (
              <SettingsField label="Provider">
                <UiSelect
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  value={form.provider}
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
            label="Model"
            hint="Open the picker to search catalog and provider models, or enter a custom id."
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
                onClick={() => setModelPickerOpen(true)}
                className={cn(
                  SETTINGS_CONTROL_CLASS,
                  'flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start transition-colors',
                  'bg-white hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-100',
                  'disabled:pointer-events-none disabled:opacity-60',
                  resolveHeroUiFieldBorderClass(showModelFieldInvalid),
                )}
              >
                <span className={cn('min-w-0 truncate font-mono text-sm', hasSelectedModel ? 'text-slate-900' : 'text-slate-400')}>
                  {hasSelectedModel ? form.modelId : 'Choose a model…'}
                </span>
                <Layers className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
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
                {moreOptionsOpen
                  ? t('designer.inspector.hideAdvanced')
                  : `▸ ${t('profile.actions.more')}`}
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
          <SettingsFormGroup

            title="Connection"

            sectionId={AI_MODELS_SECTION_ID}

            divided

            description="Optional model-level endpoint override. Leave empty to inherit the provider base URL."

          >

            <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>

              <SettingsField label="Endpoint URL" hint={endpointHint} className="md:col-span-2">

                <UiInput

                  size="sm"

                  autoDir={false}

                  value={form.baseUrl || ''}

                  onChange={(event) => onFormChange({ ...form, baseUrl: event.target.value })}

                  className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}

                />

              </SettingsField>



              {showAzureFields ? (

                <>

                  <SettingsField label="Deployment Name">

                    <UiInput

                      size="sm"

                      className={SETTINGS_CONTROL_CLASS}

                      autoDir={false}

                      value={form.deploymentName || ''}

                      onChange={(event) => onFormChange({ ...form, deploymentName: event.target.value })}

                    />

                  </SettingsField>

                  <SettingsField label="API Version">

                    <UiInput

                      size="sm"

                      className={SETTINGS_CONTROL_CLASS}

                      autoDir={false}

                      value={form.apiVersion || ''}

                      onChange={(event) => onFormChange({ ...form, apiVersion: event.target.value })}

                      placeholder="2024-02-15-preview"

                    />

                  </SettingsField>

                </>

              ) : null}

              <SettingsField label="Request timeout (ms)" hint="HTTP timeout for provider calls — not sent in the API body.">

                <UiInput

                  size="sm"

                  className={SETTINGS_CONTROL_CLASS}

                  type="number"

                  value={form.timeoutMs ?? ''}

                  onChange={(event) => onFormChange({

                    ...form,

                    timeoutMs: event.target.value ? Number(event.target.value) : undefined,

                  })}

                  placeholder="60000"

                />

              </SettingsField>

            </div>

          </SettingsFormGroup>



          <SettingsFormGroup
            title={t('settings.aiModels.profile.title')}
            sectionId={AI_MODELS_SECTION_ID}
            divided
            description={t('settings.aiModels.profile.description')}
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
            <p className="mt-2 text-[11px] text-slate-500">{t('settings.aiModels.profile.toolParserNote')}</p>
          </SettingsFormGroup>

          <SettingsFormGroup
            title={t('settings.aiModels.pricing.title')}
            sectionId={AI_MODELS_SECTION_ID}
            divided
            description={t('settings.aiModels.pricing.description')}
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
          </SettingsFormGroup>
          <SettingsFormGroup

            title="Request Parameters"

            sectionId={AI_MODELS_SECTION_ID}

            divided

            description="JSON merged into the provider API request. Set limits and sampling per model/platform — omit temperature for o-series reasoning models."

          >

            <SettingsField
              label="API request body (JSON)"
              hint="Examples: max_tokens / max_completion_tokens, temperature, reasoning_effort. Ollama uses an options object."
              labelBand={false}
            >

              <UiTextarea

                size="sm"

                autoDir={false}

                rows={8}

                value={requestParamsInput}

                disabled={fieldsDisabled}

                onChange={(event) => handleRequestParamsChange(event.target.value)}

                placeholder={'{\n  "max_completion_tokens": 4096\n}'}

                className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}

              />

            </SettingsField>

          </SettingsFormGroup>
            </>
          ) : null}

        </SettingsDisabledFieldset>

      </div>

    </CreateEditModalShell>

  );

};


