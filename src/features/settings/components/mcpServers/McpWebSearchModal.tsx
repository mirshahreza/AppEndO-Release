import React from 'react';
import { Globe, Save } from 'lucide-react';
import { FeatureToggleField, UiInput, UiSelect } from '../../../../shared/ui';
import { AI_WEB_SEARCH_PROVIDER_OPTIONS } from '../../../../shared/api/contracts/ai/constants';
import type { AiWebSearchProvider } from '../../../../shared/api/contracts/ai/types';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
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

type McpWebSearchDraft = {
  provider: AiWebSearchProvider;
  apiKey: string;
  maxResults: number;
};

type McpWebSearchModalProps = {
  open: boolean;
  draft: McpWebSearchDraft;
  formError: string | null;
  hasStoredApiKey: boolean;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onDraftChange: (next: McpWebSearchDraft) => void;
};

export const McpWebSearchModal: React.FC<McpWebSearchModalProps> = ({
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

  const title = t('settings.mcp.webSearch.title');
  const isOff = draft.provider === 'disabled';

  return (
    <CreateEditModalShell
      size="2xl"
      title={<SettingsDialogTitle icon={<Globe className="h-4 w-4 text-sky-600" />}>{title}</SettingsDialogTitle>}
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
          {t('settings.mcp.webSearch.description', {
            search: isolateText('web_search'),
            fetch: isolateText('fetch_url'),
            screenshot: isolateText('screenshot_url'),
          })}
        </p>

        <SettingsDialogError message={formError} />

        <FeatureToggleField
          id="mcp-web-search-enabled"
          checked={!isOff}
          onChange={(enabled) => onDraftChange({
            ...draft,
            provider: enabled ? (isOff ? 'brave' : draft.provider) : 'disabled',
          })}
          title={t('settings.ui.enabled')}
          description={t('settings.mcp.webSearch.enabledHint')}
        />

        <section className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
          <SettingsField label={t('settings.mcp.webSearch.provider')}>
            <UiSelect
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              value={draft.provider}
              ariaLabel={t('settings.mcp.webSearch.provider')}
              onChange={(event) => onDraftChange({
                ...draft,
                provider: event.target.value as AiWebSearchProvider,
              })}
            >
              {AI_WEB_SEARCH_PROVIDER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value === 'disabled' ? t('settings.ui.disabled') : option.label}
                </option>
              ))}
            </UiSelect>
          </SettingsField>

          <SettingsField label={t('settings.mcp.webSearch.maxResults')}>
            <UiInput
              size="sm"
              type="number"
              className={SETTINGS_CONTROL_CLASS}
              value={draft.maxResults}
              ariaLabel={t('settings.mcp.webSearch.maxResults')}
              onChange={(event) => onDraftChange({
                ...draft,
                maxResults: Number(event.target.value) || 1,
              })}
              disabled={isOff}
            />
          </SettingsField>

          <SettingsField label={t('settings.mcp.apiKey.label')} className="sm:col-span-2">
            <UiInput
              dir={draft.apiKey ? 'ltr' : undefined}
              size="sm"
              type="password"
              autoComplete="off"
              className={SETTINGS_CONTROL_CLASS}
              value={draft.apiKey}
              ariaLabel={t('settings.mcp.apiKey.label')}
              onChange={(event) => onDraftChange({ ...draft, apiKey: event.target.value })}
              placeholder={t(hasStoredApiKey ? 'settings.mcp.apiKey.stored' : 'settings.mcp.webSearch.apiKeyPlaceholder')}
              disabled={isOff}
            />
          </SettingsField>
        </section>
      </div>
    </CreateEditModalShell>
  );
};
