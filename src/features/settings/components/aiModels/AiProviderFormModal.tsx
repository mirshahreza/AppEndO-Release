import React, { useEffect, useMemo, useState } from 'react';
import { Cloud, HardDrive, Plus, Save, Server } from 'lucide-react';
import { FormSection, UiInput, UiSelect } from '../../../../shared/ui';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  AI_PROVIDER_SETUP_TEMPLATES,
  buildAiProviderConfigFromTemplate,
  getAiProviderLabel,
  getAiProviderSetupTemplate,
  getAiProviderSetupTemplateById,
  listAiProviderSetupTemplatesByHost,
  resolveAiProviderHostKind,
  type AiProviderHostKind,
} from '../../../../shared/api/contracts/ai/constants';
import type { AiProviderConfig, AiProviderKind } from '../../../../shared/api/contracts/ai/types';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SettingsField,
} from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  isolateText,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';
import {
  providerEndpointHint,
  providerHostHint,
  providerHostLabel,
  providerTemplateDescription,
  providerTemplateKeyHint,
  providerTemplateLabel,
} from './aiProviderText';
import {
  providerRequiresApiKey,
} from './constants';

type AiProviderFormModalProps = {
  open: boolean;
  mode: 'create' | 'edit';
  form: AiProviderConfig;
  configuredProviderKinds?: AiProviderKind[];
  hasStoredApiKey?: boolean;
  formError: string | null;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onFormChange: (next: AiProviderConfig) => void;
};

const HOST_BADGE_CLASS: Record<AiProviderHostKind, string> = {
  cloud: 'border-sky-200 bg-sky-50 text-sky-800',
  local: 'border-amber-200 bg-amber-50 text-amber-900',
};

const resolveTemplateIdForForm = (config: AiProviderConfig): string => {
  const normalizedBase = (config.baseUrl ?? '').trim();
  const normalizedLabel = (config.providerLabel ?? '').trim();

  const exact = AI_PROVIDER_SETUP_TEMPLATES.find((item) => {
    if (item.kind !== config.provider) return false;
    const templateBase = (item.defaultBaseUrl ?? '').trim();
    const baseMatches = normalizedBase === templateBase
      || (!normalizedBase && !templateBase);
    const labelMatches = !normalizedLabel || normalizedLabel === item.label;
    return baseMatches && labelMatches;
  });

  if (exact) return exact.id;
  return getAiProviderSetupTemplate(config.provider)?.id ?? config.provider;
};

const ProviderHostBadge: React.FC<{ hostKind: AiProviderHostKind; label: string }> = ({ hostKind, label }) => (
  <span
    className={cn(
      'inline-flex w-fit items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold',
      HOST_BADGE_CLASS[hostKind],
    )}
  >
    {hostKind === 'local' ? (
      <HardDrive className="h-3 w-3 shrink-0" aria-hidden />
    ) : (
      <Cloud className="h-3 w-3 shrink-0" aria-hidden />
    )}
    {label}
  </span>
);

export const AiProviderFormModal: React.FC<AiProviderFormModalProps> = ({
  open,
  mode,
  form,
  configuredProviderKinds = [],
  hasStoredApiKey = false,
  formError,
  isSaving,
  onClose,
  onSubmit,
  onFormChange,
}) => {
  const t = useSettingsFormT();
  const requiresApiKey = providerRequiresApiKey(form.provider);
  const endpointHint = providerEndpointHint(t, form.provider, form.baseUrl);

  const [selectedTemplateId, setSelectedTemplateId] = useState(() => resolveTemplateIdForForm(form));

  const cloudTemplates = useMemo(
    () => listAiProviderSetupTemplatesByHost('cloud'),
    [],
  );

  const localTemplates = useMemo(
    () => listAiProviderSetupTemplatesByHost('local'),
    [],
  );

  const isTemplateKindConfigured = (templateId: string) => {
    const template = getAiProviderSetupTemplateById(templateId);
    return Boolean(template && configuredProviderKinds.includes(template.kind));
  };

  const firstAddableTemplateId = useMemo(() => {
    const match = AI_PROVIDER_SETUP_TEMPLATES.find(
      (item) => !configuredProviderKinds.includes(item.kind),
    );
    return match?.id ?? AI_PROVIDER_SETUP_TEMPLATES[0]?.id ?? 'openai';
  }, [configuredProviderKinds]);

  useEffect(() => {
    if (!open || mode !== 'create') return;
    let nextId = resolveTemplateIdForForm(form);
    if (isTemplateKindConfigured(nextId)) {
      nextId = firstAddableTemplateId;
      onFormChange(buildAiProviderConfigFromTemplate(nextId));
    }
    setSelectedTemplateId(nextId);
  }, [open, mode]);

  const setupTemplate = mode === 'create'
    ? getAiProviderSetupTemplateById(selectedTemplateId) ?? getAiProviderSetupTemplate(form.provider)
    : getAiProviderSetupTemplate(form.provider);

  const hostKind = mode === 'create' && setupTemplate
    ? setupTemplate.hostKind
    : resolveAiProviderHostKind(form.provider, form.baseUrl);

  const canAddSelectedTemplate = mode !== 'create'
    || !isTemplateKindConfigured(selectedTemplateId);

  if (!open) return null;

  const displayName = getAiProviderLabel(form.provider, form.providerLabel);
  const baseUrlPlaceholder = setupTemplate?.baseUrlPlaceholder
    ?? setupTemplate?.defaultBaseUrl
    ?? 'https://…';

  const title = mode === 'create'
    ? t('settings.ai.addProvider')
    : t('settings.ai.providerForm.editTitle', { name: isolateText(displayName) });
  const templateOptionLabel = (item: (typeof cloudTemplates)[number]): string => (
    configuredProviderKinds.includes(item.kind)
      ? t('settings.ai.providerForm.alreadyAdded', { name: providerTemplateLabel(t, item) })
      : providerTemplateLabel(t, item)
  );

  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplateId(templateId);
    onFormChange(buildAiProviderConfigFromTemplate(templateId));
  };

  return (
    <CreateEditModalShell
      size="4xl"
      title={(
        <SettingsDialogTitle icon={<Server className="h-4 w-4 text-violet-600" />}>{title}</SettingsDialogTitle>
      )}
      ariaLabel={title}
      {...settingsDialogCloseProps(isSaving, onClose)}
      onBackdropClick={isSaving ? undefined : onClose}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={onSubmit}
            isBusy={isSaving}
            disabled={mode === 'create' && !canAddSelectedTemplate}
            icon={mode === 'create'
              ? <Plus className="h-3.5 w-3.5" aria-hidden />
              : <Save className="h-3.5 w-3.5" aria-hidden />}
            label={t(mode === 'create' ? 'settings.ai.addProvider' : 'actions.save')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <SettingsDialogError message={formError} />

        {mode === 'create' ? (
          <FormSection
            title={t('settings.ai.providerForm.type')}
            hint={t('settings.ai.providerForm.typeHint')}
          >
            <>
              <SettingsField label={t('settings.ai.providerForm.template')}>
                <UiSelect
                  size="sm"
                  clipSafePopover
                  popoverPlacement="bottom"
                  shouldFlip
                  className={SETTINGS_CONTROL_CLASS}
                  value={selectedTemplateId}
                  ariaLabel={t('settings.ai.providerForm.template')}
                  onChange={(event) => handleTemplateChange(event.target.value)}
                >
                  <optgroup label={t('settings.ai.providerForm.cloudGroup')}>
                    {cloudTemplates.map((item) => (
                      <option
                        key={item.id}
                        value={item.id}
                        disabled={configuredProviderKinds.includes(item.kind)}
                      >
                        {templateOptionLabel(item)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t('settings.ai.providerForm.localGroup')}>
                    {localTemplates.map((item) => (
                      <option
                        key={item.id}
                        value={item.id}
                        disabled={configuredProviderKinds.includes(item.kind)}
                      >
                        {templateOptionLabel(item)}
                      </option>
                    ))}
                  </optgroup>
                </UiSelect>
              </SettingsField>
              {!canAddSelectedTemplate ? (
                <p className="text-xs text-amber-800">{t('settings.ai.providerForm.alreadyConfigured')}</p>
              ) : null}
              {setupTemplate ? (
                <div className="flex flex-col gap-1.5">
                  <ProviderHostBadge hostKind={setupTemplate.hostKind} label={providerHostLabel(t, setupTemplate.hostKind)} />
                  <p className={cn('text-xs leading-relaxed', TEXT_SECONDARY_CLASS)}>{providerTemplateDescription(t, setupTemplate)}</p>
                </div>
              ) : null}
            </>
          </FormSection>
        ) : null}

        <FormSection
          title={t('settings.ai.providerForm.provider')}
          divided={mode === 'create'}
          hint={t('settings.ai.providerForm.providerHint')}
        >
          <div className="flex flex-wrap items-center gap-2">
            <ProviderHostBadge hostKind={hostKind} label={providerHostLabel(t, hostKind)} />
            <span className={cn('text-xs', TEXT_MUTED_CLASS)}>{providerHostHint(t, hostKind)}</span>
          </div>
          <SettingsField label={t('columns.common.name')}>
            <UiInput
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              value={form.providerLabel || ''}
              ariaLabel={t('columns.common.name')}
              placeholder={getAiProviderLabel(form.provider)}
              onChange={(event) => onFormChange({ ...form, providerLabel: event.target.value })}
            />
          </SettingsField>
        </FormSection>

        {requiresApiKey ? (
          <FormSection
            title={t('settings.ai.providerForm.credentials')}
            divided
            description={setupTemplate ? providerTemplateKeyHint(t, setupTemplate) : t('settings.ai.providerForm.credentialsHint')}
          >
            <SettingsField
              label={t('settings.ai.providerForm.apiKey')}
              hint={hasStoredApiKey && !form.apiKey?.trim()
                ? t('settings.ai.providerForm.apiKeyStored')
                : undefined}
            >
              <UiInput
                dir={form.apiKey ? 'ltr' : undefined}
                size="sm"
                type="password"
                value={form.apiKey || ''}
                placeholder={t(hasStoredApiKey
                  ? 'settings.ai.providerForm.apiKeyReplacePlaceholder'
                  : 'settings.ai.providerForm.apiKeyPlaceholder')}
                ariaLabel={t('settings.ai.providerForm.apiKey')}
                onChange={(event) => onFormChange({ ...form, apiKey: event.target.value })}
                autoComplete="off"
                className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}
              />
            </SettingsField>
          </FormSection>
        ) : null}

        <FormSection
          title={t('settings.ai.connection')}
          divided={requiresApiKey || mode === 'create'}
          hint={t(hostKind === 'local'
            ? 'settings.ai.providerForm.connectionHintLocal'
            : 'settings.ai.providerForm.connectionHintCloud')}
        >
          <SettingsField label={t('settings.ai.providerForm.baseUrl')} hint={endpointHint}>
            <UiInput
              dir="ltr"
              size="sm"
              value={form.baseUrl || ''}
              autoDir={false}
              ariaLabel={t('settings.ai.providerForm.baseUrl')}
              placeholder={baseUrlPlaceholder}
              onChange={(event) => onFormChange({ ...form, baseUrl: event.target.value })}
              className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}
            />
          </SettingsField>
        </FormSection>
      </div>
    </CreateEditModalShell>
  );
};
