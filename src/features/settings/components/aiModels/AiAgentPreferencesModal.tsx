import React from 'react';
import { Save, X } from 'lucide-react';
import { AppButton } from '../../../../shared/ui/AppButton';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { UiSegmentedControl } from '../../../../shared/ui/UiSegmentedControl';
import { UiInput, UiSelect } from '../../../../shared/ui';
import { useCultureT } from '../../../../core/culture/CultureContext';
import {
  AI_GOVERNANCE_DEPTHS,
  type AiGovernanceDepth,
} from '../../../../shared/api/contracts/ai/types';
import {
  CHAT_RETENTION_DAYS_RANGE,
  DEFAULT_AI_AGENT_SETTINGS,
  QUERY_READONLY_MAX_ROWS_RANGE,
  QUERY_READONLY_TIMEOUT_SECONDS_RANGE,
} from '../../../../shared/api/contracts/ai/constants';
import type { AiAgentSettingsUpdate } from '../../../../shared/api/queries/aiAgentSettings';
import {
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SettingsField,
  SettingsToggleField,
} from '../form/SettingsFormPrimitives';

type AiAgentPreferencesModalProps = {
  open: boolean;
  draft: AiAgentSettingsUpdate;
  /** #31 A5 — enabled local chat models (targets of hybrid routing). */
  localModelOptions: Array<{ id: string; label: string }>;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onDraftChange: (next: AiAgentSettingsUpdate) => void;
};

export const AiAgentPreferencesModal: React.FC<AiAgentPreferencesModalProps> = ({
  open,
  draft,
  localModelOptions,
  isSaving,
  onClose,
  onSubmit,
  onDraftChange,
}) => {
  const t = useCultureT();
  if (!open) return null;
  const governanceDepth: AiGovernanceDepth = draft.governanceDepth ?? 'AUTO';

  return (
    <CreateEditModalShell
      size="lg"
      title="Agent context preferences"
      onClose={onClose}
      footer={(
        <>
          <AppButton intent="cancel" onClick={onClose} disabled={isSaving}>
            <X className="h-3.5 w-3.5" />
            Cancel
          </AppButton>
          <AppButton intent="primary" onClick={onSubmit} disabled={isSaving}>
            <Save className="h-3.5 w-3.5" />
            {isSaving ? 'Saving...' : 'Save'}
          </AppButton>
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <SettingsToggleField
          id="ai-agent-context-summarize-with-llm"
          checked={draft.contextSummarizeWithLlm ?? true}
          onChange={(checked) => onDraftChange({
            ...draft,
            contextSummarizeWithLlm: checked,
          })}
          title="LLM segment history summaries"
          description="When on, long chat segments are summarized with a cheap model before assembly (TOK-15). When off, only heuristic summaries are used — faster and cheaper, but less nuanced."
        />
        <SettingsField
          label={t('settings.aiAgent.governanceDepth.label')}
          hint={t(`settings.aiAgent.governanceDepth.hint.${governanceDepth}`)}
        >
          <UiSegmentedControl
            ariaLabel={t('settings.aiAgent.governanceDepth.label')}
            selectedKey={governanceDepth}
            onSelectionChange={(key) => onDraftChange({
              ...draft,
              governanceDepth: key as AiGovernanceDepth,
            })}
            items={AI_GOVERNANCE_DEPTHS.map((depth) => ({
              id: depth,
              label: t(`settings.aiAgent.governanceDepth.option.${depth}`),
            }))}
          />
        </SettingsField>
        <div className="grid w-full grid-cols-2 items-start gap-3">
          <SettingsField
            label={t('settings.aiAgent.queryReadonly.timeout.label')}
            hint={t('settings.aiAgent.queryReadonly.timeout.hint')}
          >
            <UiInput
              size="sm"
              type="number"
              min={QUERY_READONLY_TIMEOUT_SECONDS_RANGE.min}
              max={QUERY_READONLY_TIMEOUT_SECONDS_RANGE.max}
              value={draft.queryReadonlyTimeoutSeconds ?? DEFAULT_AI_AGENT_SETTINGS.queryReadonlyTimeoutSeconds}
              onChange={(event) => onDraftChange({
                ...draft,
                queryReadonlyTimeoutSeconds: Number(event.target.value || 0),
              })}
              ariaLabel={t('settings.aiAgent.queryReadonly.timeout.label')}
            />
          </SettingsField>
          <SettingsField
            label={t('settings.aiAgent.queryReadonly.maxRows.label')}
            hint={t('settings.aiAgent.queryReadonly.maxRows.hint')}
          >
            <UiInput
              size="sm"
              type="number"
              min={QUERY_READONLY_MAX_ROWS_RANGE.min}
              max={QUERY_READONLY_MAX_ROWS_RANGE.max}
              value={draft.queryReadonlyMaxRows ?? DEFAULT_AI_AGENT_SETTINGS.queryReadonlyMaxRows}
              onChange={(event) => onDraftChange({
                ...draft,
                queryReadonlyMaxRows: Number(event.target.value || 0),
              })}
              ariaLabel={t('settings.aiAgent.queryReadonly.maxRows.label')}
            />
          </SettingsField>
        </div>
        <SettingsField
          label={t('settings.aiAgent.chatRetentionDays.label')}
          hint={t('settings.aiAgent.chatRetentionDays.hint')}
        >
          <UiInput
            size="sm"
            type="number"
            min={0}
            max={CHAT_RETENTION_DAYS_RANGE.max}
            value={draft.chatRetentionDays ?? DEFAULT_AI_AGENT_SETTINGS.chatRetentionDays}
            onChange={(event) => onDraftChange({
              ...draft,
              chatRetentionDays: Number(event.target.value || 0),
            })}
            ariaLabel={t('settings.aiAgent.chatRetentionDays.label')}
          />
        </SettingsField>
        <SettingsToggleField
          id="ai-agent-send-sample-data-to-cloud-models"
          checked={draft.sendSampleDataToCloudModels ?? true}
          onChange={(checked) => onDraftChange({
            ...draft,
            sendSampleDataToCloudModels: checked,
          })}
          title={t('settings.aiAgent.sendSampleDataToCloudModels.label')}
          description={t('settings.aiAgent.sendSampleDataToCloudModels.hint')}
        />
        <SettingsToggleField
          id="ai-agent-route-simple-tasks-to-local-model"
          checked={draft.routeSimpleTasksToLocalModel ?? false}
          onChange={(checked) => onDraftChange({
            ...draft,
            routeSimpleTasksToLocalModel: checked,
            simpleTaskLocalModelId: draft.simpleTaskLocalModelId || localModelOptions[0]?.id || '',
          })}
          title={t('settings.aiAgent.routeSimpleTasks.label')}
          description={t('settings.aiAgent.routeSimpleTasks.hint')}
        />
        {draft.routeSimpleTasksToLocalModel ? (
          <SettingsField
            label={t('settings.aiAgent.routeSimpleTasks.model.label')}
            hint={localModelOptions.length === 0 ? t('settings.aiAgent.routeSimpleTasks.model.empty') : undefined}
          >
            <UiSelect
              size="sm"
              value={draft.simpleTaskLocalModelId ?? ''}
              ariaLabel={t('settings.aiAgent.routeSimpleTasks.model.label')}
              onChange={(event) => onDraftChange({ ...draft, simpleTaskLocalModelId: event.target.value })}
            >
              <option value="">{t('settings.aiAgent.routeSimpleTasks.model.placeholder')}</option>
              {localModelOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </UiSelect>
          </SettingsField>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
