import React from 'react';
import { Save, Settings2 } from 'lucide-react';
import { UiInput } from '../../../../shared/ui';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import type { AiGlobalSettings } from '../../../../shared/api/contracts/ai/types';
import { AGENT_DISPLAY_NAME_MAX_LENGTH } from '../../../../shared/api/contracts/ai/validators';
import { ENDO_DEFAULT_DISPLAY_NAME } from '../../../../shared/lib/endoDisplayName';
import {
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SETTINGS_CONTROL_CLASS,
  SettingsDisabledFieldset,
  SettingsField,
  SettingsToggleField,
} from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogNotLoaded,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';

type AiChatPreferencesModalProps = {
  open: boolean;
  draft: AiGlobalSettings;
  isSaving: boolean;
  /** False until the saved settings arrive: saving then would overwrite them with defaults. */
  settingsReady: boolean;
  formError: string | null;
  onClose: () => void;
  onSubmit: () => void;
  onDraftChange: (next: AiGlobalSettings) => void;
};

export const AiChatPreferencesModal: React.FC<AiChatPreferencesModalProps> = ({
  open,
  draft,
  isSaving,
  settingsReady,
  formError,
  onClose,
  onSubmit,
  onDraftChange,
}) => {
  const t = useSettingsFormT();
  if (!open) return null;

  return (
    <CreateEditModalShell
      size="lg"
      title={(
        <SettingsDialogTitle icon={<Settings2 className="h-4 w-4 text-violet-600" />}>
          {t('settings.ai.preferencesDialog.title')}
        </SettingsDialogTitle>
      )}
      ariaLabel={t('settings.ai.preferencesDialog.title')}
      {...settingsDialogCloseProps(isSaving, onClose)}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={onSubmit}
            isBusy={isSaving}
            disabled={!settingsReady}
            icon={<Save className="h-3.5 w-3.5" aria-hidden />}
            label={t('actions.save')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        {settingsReady ? <SettingsDialogError message={formError} /> : <SettingsDialogNotLoaded />}
        <SettingsToggleField
          id="ai-chat-enabled"
          checked={draft.enabled}
          onChange={(checked) => onDraftChange({
            ...draft,
            enabled: checked,
          })}
          title={t('settings.ai.preferencesDialog.enabled.label')}
          description={t('settings.ai.preferencesDialog.enabled.hint')}
        />

        <SettingsDisabledFieldset disabled={!draft.enabled}>
          <SettingsField
            label={t('settings.ai.preferencesDialog.displayName.label')}
            hint={t('settings.ai.preferencesDialog.displayName.hint', { name: ENDO_DEFAULT_DISPLAY_NAME })}
          >
            <UiInput
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              value={draft.agentDisplayName ?? ''}
              maxLength={AGENT_DISPLAY_NAME_MAX_LENGTH}
              placeholder={ENDO_DEFAULT_DISPLAY_NAME}
              ariaLabel={t('settings.ai.preferencesDialog.displayName.label')}
              onChange={(event) => onDraftChange({
                ...draft,
                agentDisplayName: event.target.value,
              })}
            />
          </SettingsField>
          <SettingsField label={t('settings.ai.preferencesDialog.rateLimit.label')}>
            <UiInput
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              type="number"
              min={1}
              ariaLabel={t('settings.ai.preferencesDialog.rateLimit.label')}
              value={draft.chatRateLimitPerMinute}
              onChange={(event) => onDraftChange({
                ...draft,
                chatRateLimitPerMinute: Number(event.target.value) || 1,
              })}
            />
          </SettingsField>
        </SettingsDisabledFieldset>
      </div>
    </CreateEditModalShell>
  );
};
