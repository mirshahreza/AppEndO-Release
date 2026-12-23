import React from 'react';
import { PlugZap, Save } from 'lucide-react';
import { MCP_WHO_MAY_CONNECT, type McpWhoMayConnect } from '../../../../shared/api/contracts/ai/mcpClient';
import type { AiMcpInboundHostSettings } from '../../../../shared/api/contracts/ai/types';
import { FeatureToggleField, UiSelect } from '../../../../shared/ui';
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
import { McpClientsList } from './McpClientsList';

type McpInboundHostModalProps = {
  open: boolean;
  draft: AiMcpInboundHostSettings;
  formError: string | null;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onDraftChange: (next: AiMcpInboundHostSettings) => void;
};

export const McpInboundHostModal: React.FC<McpInboundHostModalProps> = ({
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

  const title = t('settings.mcp.inbound.title');

  return (
    <CreateEditModalShell
      size="4xl"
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

        <SettingsField label={t('settings.mcp.inbound.who.label')} hint={t('settings.mcp.inbound.who.hint')}>
          <UiSelect
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={draft.whoMayConnect}
            ariaLabel={t('settings.mcp.inbound.who.label')}
            onChange={(event) => onDraftChange({ ...draft, whoMayConnect: event.target.value as McpWhoMayConnect })}
            disabled={!draft.enabled}
          >
            {MCP_WHO_MAY_CONNECT.map((who) => (
              <option key={who} value={who}>{t(`settings.mcp.inbound.who.${who}`)}</option>
            ))}
          </UiSelect>
        </SettingsField>

        <McpClientsList />
      </div>
    </CreateEditModalShell>
  );
};
