import React from 'react';
import { PlugZap, Save } from 'lucide-react';
import { BASE_ROLES } from '../../../../shared/api/contracts/roles/constants';
import { FeatureToggleField, UiInput, UiSelect } from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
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

type McpInboundHostDraft = {
  enabled: boolean;
  apiKey: string;
  serviceRoleName: string;
};

type McpInboundHostModalProps = {
  open: boolean;
  draft: McpInboundHostDraft;
  formError: string | null;
  hasStoredApiKey: boolean;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onDraftChange: (next: McpInboundHostDraft) => void;
};

export const McpInboundHostModal: React.FC<McpInboundHostModalProps> = ({
  open,
  draft,
  formError,
  hasStoredApiKey,
  isSaving,
  onClose,
  onSubmit,
  onDraftChange,
}) => {
  const t = useSettingsFormT();
  if (!open) return null;

  const title = t('settings.mcp.inbound.title');

  return (
    <CreateEditModalShell
      size="xl"
      title={<SettingsDialogTitle icon={<PlugZap className="h-4 w-4 text-emerald-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(isSaving, onClose)}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={onSubmit}
            isBusy={isSaving}
            icon={<Save className="h-3.5 w-3.5" aria-hidden />}
            label={t('actions.save')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <p className={cn('text-xs leading-relaxed', TEXT_SECONDARY_CLASS)}>
          {t('settings.mcp.inbound.description', {
            path: isolateText('/api/mcp'),
            bearer: isolateText('Authorization: Bearer'),
            header: isolateText('X-API-Key'),
          })}
        </p>

        <SettingsDialogError message={formError} />

        <FeatureToggleField
          id="mcp-inbound-enabled"
          checked={draft.enabled}
          onChange={(enabled) => onDraftChange({ ...draft, enabled })}
          title={t('settings.ui.enabled')}
          description={t('settings.mcp.inbound.enabledHint')}
        />

        <SettingsField label={t('settings.mcp.inbound.role.label')} hint={t('settings.mcp.inbound.role.hint')}>
          <UiSelect
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={draft.serviceRoleName}
            ariaLabel={t('settings.mcp.inbound.role.label')}
            onChange={(event) => onDraftChange({ ...draft, serviceRoleName: event.target.value })}
            disabled={!draft.enabled}
          >
            {BASE_ROLES.map((roleName) => (
              <option key={roleName} value={roleName}>{roleName}</option>
            ))}
          </UiSelect>
        </SettingsField>

        <SettingsField label={t('settings.mcp.apiKey.label')}>
          <UiInput
            dir={draft.apiKey ? 'ltr' : undefined}
            size="sm"
            type="password"
            autoComplete="off"
            className={SETTINGS_CONTROL_CLASS}
            value={draft.apiKey}
            ariaLabel={t('settings.mcp.apiKey.label')}
            onChange={(event) => onDraftChange({ ...draft, apiKey: event.target.value })}
            placeholder={t(hasStoredApiKey ? 'settings.mcp.apiKey.stored' : 'settings.mcp.inbound.apiKeyPlaceholder')}
            disabled={!draft.enabled}
          />
        </SettingsField>
      </div>
    </CreateEditModalShell>
  );
};
