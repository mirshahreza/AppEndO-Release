import React from 'react';
import { Save, Send } from 'lucide-react';
import { UiTextarea } from '../../../../shared/ui';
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

type McpHttpDraft = {
  allowedHostnamesText: string;
};

type McpHttpModalProps = {
  open: boolean;
  draft: McpHttpDraft;
  formError: string | null;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onDraftChange: (next: McpHttpDraft) => void;
};

export const McpHttpModal: React.FC<McpHttpModalProps> = ({
  open,
  draft,
  formError,
  isSaving,
  onClose,
  onSubmit,
  onDraftChange,
}) => {
  const t = useSettingsFormT();
  if (!open) return null;

  const title = t('settings.mcp.http.title');

  return (
    <CreateEditModalShell
      size="xl"
      title={<SettingsDialogTitle icon={<Send className="h-4 w-4 text-sky-600" />}>{title}</SettingsDialogTitle>}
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
          {t('settings.mcp.http.description', { tool: isolateText('http_request') })}
        </p>

        <SettingsDialogError message={formError} />

        <SettingsField label={t('settings.mcp.http.hostnames.label')} hint={t('settings.mcp.http.hostnames.hint')}>
          <UiTextarea
            size="sm"
            rows={6}
            dir="ltr"
            aiAssist={false}
            className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}
            value={draft.allowedHostnamesText}
            ariaLabel={t('settings.mcp.http.hostnames.label')}
            onChange={(event) => onDraftChange({
              ...draft,
              allowedHostnamesText: event.target.value,
            })}
            placeholder={'api.example.com\nhooks.example.com'}
          />
        </SettingsField>
      </div>
    </CreateEditModalShell>
  );
};
