import React, { useState } from 'react';
import { Plus, Save, Server } from 'lucide-react';
import { FeatureToggleField, UiInput, UiSelect, UiTextarea } from '../../../../shared/ui';
import type { AiMcpServerConfig } from '../../../../shared/api/contracts/ai/types';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS,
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
import { cn } from '../../../../lib/utils';
import {
  formatCommaSeparatedList,
  MCP_TRANSPORT_OPTIONS,
  parseCommaSeparatedList,
  parseEnvRecord,
  serializeEnvRecord,
  slugifyMcpServerId,
} from './constants';

type McpServerFormModalProps = {
  open: boolean;
  mode: 'create' | 'edit';
  form: AiMcpServerConfig;
  formError: string | null;
  isSaving: boolean;
  readOnly?: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onFormChange: (next: AiMcpServerConfig) => void;
};

export const McpServerFormModal: React.FC<McpServerFormModalProps> = ({
  open,
  mode,
  form,
  formError,
  isSaving,
  readOnly = false,
  onClose,
  onSubmit,
  onFormChange,
}) => {
  const t = useSettingsFormT();
  const [argsInput, setArgsInput] = useState('');
  const [allowedToolsInput, setAllowedToolsInput] = useState('');
  const [envInput, setEnvInput] = useState('');

  const showRemoteFields = form.transport === 'sse' || form.transport === 'http';
  const showStdioFields = form.transport === 'stdio';

  // Only when the dialog opens: re-reading the parsed values on each keystroke would drop a comma
  // or an unfinished line while the user is still typing it.
  React.useEffect(() => {
    if (!open) return;
    setArgsInput(formatCommaSeparatedList(form.args));
    setAllowedToolsInput(formatCommaSeparatedList(form.allowedTools));
    setEnvInput(serializeEnvRecord(form.env));
  }, [open]);

  if (!open) return null;

  const title = readOnly
    ? t('settings.mcp.server.viewTitle', { name: isolateText(form.label) })
    : mode === 'create'
      ? t('settings.mcp.server.createTitle')
      : t('settings.mcp.server.editTitle', { name: isolateText(form.label) });

  return (
    <CreateEditModalShell
      size="3xl"
      title={<SettingsDialogTitle icon={<Server className="h-4 w-4 text-violet-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(isSaving, onClose)}
      footer={(
        <>
          <SettingsDialogCancelButton
            onClick={onClose}
            disabled={isSaving}
            label={readOnly ? t('actions.close') : undefined}
          />
          {!readOnly ? (
            <SettingsDialogSubmitButton
              onClick={onSubmit}
              isBusy={isSaving}
              icon={mode === 'create'
                ? <Plus className="h-3.5 w-3.5" aria-hidden />
                : <Save className="h-3.5 w-3.5" aria-hidden />}
              label={t(mode === 'create' ? 'actions.create' : 'actions.save')}
            />
          ) : null}
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        {readOnly ? (
          <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('settings.mcp.server.managedByPackage')}</p>
        ) : null}
        <SettingsDialogError message={formError} />

        <section className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
          <SettingsField label={t('columns.common.label')}>
            <UiInput
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              ariaLabel={t('columns.common.label')}
              value={form.label}
              disabled={readOnly}
              onChange={(event) => {
                const label = event.target.value;
                onFormChange({
                  ...form,
                  label,
                  id: mode === 'create' && !form.id.trim() ? slugifyMcpServerId(label) : form.id,
                });
              }}
            />
          </SettingsField>

          <SettingsField label={t('settings.mcp.server.id')}>
            <UiInput
              dir="ltr"
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              ariaLabel={t('settings.mcp.server.id')}
              value={form.id}
              disabled={mode === 'edit' || readOnly}
              onChange={(event) => onFormChange({ ...form, id: event.target.value })}
            />
          </SettingsField>

          <SettingsField label={t('settings.mcp.server.transport')}>
            <UiSelect
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              ariaLabel={t('settings.mcp.server.transport')}
              value={form.transport}
              disabled={readOnly}
              onChange={(event) => onFormChange({
                ...form,
                transport: event.target.value as AiMcpServerConfig['transport'],
              })}
            >
              {MCP_TRANSPORT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>{t(option.labelKey)}</option>
              ))}
            </UiSelect>
          </SettingsField>

          <FeatureToggleField
            id="mcp-server-enabled"
            className="sm:pt-8"
            checked={form.enabled}
            disabled={readOnly}
            onChange={(enabled) => onFormChange({ ...form, enabled })}
            title={t('settings.ui.enabled')}
            description={t('settings.mcp.server.enabledHint')}
          />
        </section>

        {showStdioFields ? (
          <section className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
            <SettingsField label={t('settings.mcp.server.command')} className="sm:col-span-2">
              <UiInput
                dir="ltr"
                size="sm"
                autoDir={false}
                className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}
                ariaLabel={t('settings.mcp.server.command')}
                value={form.command ?? ''}
                disabled={readOnly}
                onChange={(event) => onFormChange({ ...form, command: event.target.value })}
                placeholder="npx"
              />
            </SettingsField>
            <SettingsField label={t('settings.mcp.server.args')} hint={t('settings.mcp.server.argsHint')} className="sm:col-span-2">
              <UiInput
                dir="ltr"
                size="sm"
                autoDir={false}
                className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}
                ariaLabel={t('settings.mcp.server.args')}
                value={argsInput}
                disabled={readOnly}
                onChange={(event) => {
                  setArgsInput(event.target.value);
                  onFormChange({ ...form, args: parseCommaSeparatedList(event.target.value) });
                }}
                placeholder="-y, @modelcontextprotocol/server-filesystem, /path"
              />
            </SettingsField>
          </section>
        ) : null}

        {showRemoteFields ? (
          <SettingsField label={t('settings.mcp.server.url')}>
            <UiInput
              dir="ltr"
              size="sm"
              autoDir={false}
              className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}
              ariaLabel={t('settings.mcp.server.url')}
              value={form.url ?? ''}
              disabled={readOnly}
              onChange={(event) => onFormChange({ ...form, url: event.target.value })}
              placeholder="https://mcp.example.com/sse"
            />
          </SettingsField>
        ) : null}

        <SettingsField label={t('settings.mcp.server.allowedTools')} hint={t('settings.mcp.server.allowedToolsHint')}>
          <UiInput
            dir="ltr"
            size="sm"
            autoDir={false}
            className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}
            ariaLabel={t('settings.mcp.server.allowedTools')}
            value={allowedToolsInput}
            disabled={readOnly}
            onChange={(event) => {
              setAllowedToolsInput(event.target.value);
              onFormChange({ ...form, allowedTools: parseCommaSeparatedList(event.target.value) });
            }}
            placeholder="tool_a, tool_b"
          />
        </SettingsField>

        <SettingsField label={t('settings.mcp.server.env')} hint={t('settings.mcp.server.envHint')}>
          <UiTextarea
            size="sm"
            dir="ltr"
            aiAssist={false}
            className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}
            ariaLabel={t('settings.mcp.server.env')}
            value={envInput}
            disabled={readOnly}
            onChange={(event) => {
              setEnvInput(event.target.value);
              onFormChange({ ...form, env: parseEnvRecord(event.target.value) });
            }}
            placeholder={'API_KEY=secret\nDEBUG=true'}
          />
        </SettingsField>

        <SettingsField label={t('columns.common.note')}>
          <UiTextarea
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            ariaLabel={t('columns.common.note')}
            value={form.note ?? ''}
            disabled={readOnly}
            onChange={(event) => onFormChange({ ...form, note: event.target.value })}
          />
        </SettingsField>
      </div>
    </CreateEditModalShell>
  );
};
