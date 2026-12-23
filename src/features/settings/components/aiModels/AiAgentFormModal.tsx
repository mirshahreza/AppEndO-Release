import React, { useState } from 'react';
import { Save, Users } from 'lucide-react';
import { useCultureT } from '../../../../core/culture/CultureContext';
import { AGENT_RUN_LIMIT_KEYS, type AgentRunLimits } from '../../../../shared/api/contracts/ai/agentDefinition';
import {
  AGENT_EXTRA_INSTRUCTIONS_MAX_CHARS,
  type AgentCatalogItem,
} from '../../../../shared/api/contracts/ai/agentOverride';
import { AI_AUTONOMY_TIERS, isAiAutonomyTier, type AiAutonomyTier } from '../../../../shared/api/contracts/ai/autonomyTiers';
import { isAiModelChatCapable } from '../../../../shared/api/contracts/ai/constants';
import type { AiModelPublicEntry } from '../../../../shared/api/contracts/ai/types';
import { formatDeleteErrorMessage } from '../../../../shared/api/mutationErrorMessage';
import { useSaveAgentSettingsMutation } from '../../../../shared/api/queries/aiAgents';
import { UiInput, UiSelect, UiTextarea } from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { SETTINGS_FORM_GROUP_BODY_STACK_CLASS, SettingsField, SettingsToggleField } from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';

/** #242 — the admin's settings of one agent or skill. An empty field keeps what the definition says. */

const AUTONOMY_LABEL_KEYS: Record<AiAutonomyTier, string> = {
  ADVISOR_ONLY: 'endo.autonomy.advisorOnly.label',
  CO_PILOT: 'endo.autonomy.coPilot.label',
  AUTOPILOT: 'endo.autonomy.autopilot.label',
};

type AiAgentFormModalProps = {
  item: AgentCatalogItem;
  models: readonly AiModelPublicEntry[];
  onClose: () => void;
};

export const AiAgentFormModal: React.FC<AiAgentFormModalProps> = ({ item, models, onClose }) => {
  const t = useCultureT();
  const save = useSaveAgentSettingsMutation();
  const [enabled, setEnabled] = useState(item.override.enabled);
  const [modelId, setModelId] = useState(item.override.modelId ?? '');
  const [autonomyMax, setAutonomyMax] = useState<string>(item.override.autonomyMax ?? '');
  const [extraInstructions, setExtraInstructions] = useState(item.override.extraInstructions ?? '');
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(
    AGENT_RUN_LIMIT_KEYS.map((key) => [key, item.override.limits[key]?.toString() ?? '']),
  ));
  const [error, setError] = useState<string | null>(null);

  const isAgent = item.targetKind === 'agent';
  // A model that was turned off after it was chosen stays in the list, so saving does not drop it silently.
  const modelOptions = models.filter((model) => (
    model.id === item.override.modelId || (model.enabled && isAiModelChatCapable(model) && model.capabilities.tools)
  ));
  const definitionTier = item.autonomyMax ?? 'AUTOPILOT';
  const tierOptions = AI_AUTONOMY_TIERS.slice(0, AI_AUTONOMY_TIERS.indexOf(definitionTier) + 1);

  const submit = async () => {
    setError(null);
    const typed = Object.entries(limits).filter(([, value]) => value.trim());
    if (typed.some(([, value]) => !Number.isInteger(Number(value)) || Number(value) <= 0)) {
      setError(t('settings.ai.agents.limits.invalid'));
      return;
    }
    try {
      await save.mutateAsync({
        targetKind: item.targetKind,
        targetKey: item.key,
        enabled,
        modelId: modelId || null,
        autonomyMax: isAiAutonomyTier(autonomyMax) ? autonomyMax : null,
        extraInstructions: extraInstructions.trim() || null,
        limits: Object.fromEntries(typed.map(([key, value]) => [key, Number(value)])) as AgentRunLimits,
      });
      onClose();
    } catch (saveError) {
      setError(formatDeleteErrorMessage(saveError, t, 'settings.dialog.saveFailed'));
    }
  };

  return (
    <CreateEditModalShell
      size="lg"
      title={(
        <SettingsDialogTitle icon={<Users className="h-4 w-4 text-violet-600" />}>
          {t(item.titleKey)}
        </SettingsDialogTitle>
      )}
      ariaLabel={t(item.titleKey)}
      {...settingsDialogCloseProps(save.isPending, onClose)}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={save.isPending} />
          <SettingsDialogSubmitButton
            onClick={() => { void submit(); }}
            isBusy={save.isPending}
            icon={<Save className="h-3.5 w-3.5" aria-hidden />}
            label={t('actions.save')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <SettingsDialogError message={error} />
        {item.canDisable ? (
          <SettingsToggleField
            id="ai-agent-enabled"
            checked={enabled}
            onChange={setEnabled}
            title={t('settings.ai.agents.enabled')}
            description={t(`settings.ai.agents.enabled.hint.${item.targetKind}`)}
          />
        ) : null}
        {isAgent ? (
          <>
            <div className="grid w-full grid-cols-1 items-start gap-3 sm:grid-cols-2">
              <SettingsField label={t('settings.ai.agents.model')} hint={t('settings.ai.agents.model.hint')}>
                <UiSelect
                  size="sm"
                  className="block w-full min-w-0"
                  value={modelId}
                  ariaLabel={t('settings.ai.agents.model')}
                  onChange={(event) => setModelId(event.target.value)}
                >
                  <option value="">{t('settings.ai.agents.model.default')}</option>
                  {modelOptions.map((model) => <option key={model.id} value={model.id}>{model.name}</option>)}
                </UiSelect>
              </SettingsField>
              <SettingsField label={t('settings.ai.agents.autonomy')} hint={t('settings.ai.agents.autonomy.hint')}>
                <UiSelect
                  size="sm"
                  className="block w-full min-w-0"
                  value={autonomyMax}
                  ariaLabel={t('settings.ai.agents.autonomy')}
                  onChange={(event) => setAutonomyMax(event.target.value)}
                >
                  <option value="">{t('settings.ai.agents.autonomy.default')}</option>
                  {tierOptions.map((tier) => <option key={tier} value={tier}>{t(AUTONOMY_LABEL_KEYS[tier])}</option>)}
                </UiSelect>
              </SettingsField>
            </div>
            <div className="grid w-full grid-cols-1 items-start gap-3 sm:grid-cols-3">
              {AGENT_RUN_LIMIT_KEYS.map((key) => (
                <SettingsField key={key} label={t(`settings.ai.agents.limits.${key}`)}>
                  <UiInput
                    dir="ltr"
                    size="sm"
                    type="number"
                    min={1}
                    autoDir={false}
                    aiAssist={false}
                    value={limits[key] ?? ''}
                    placeholder={item.limits[key]?.toString() ?? t('settings.ai.agents.limits.none')}
                    ariaLabel={t(`settings.ai.agents.limits.${key}`)}
                    onChange={(event) => setLimits((current) => ({ ...current, [key]: event.target.value }))}
                  />
                </SettingsField>
              ))}
            </div>
          </>
        ) : null}
        <SettingsField label={t('settings.ai.agents.instructions')} hint={t('settings.ai.agents.instructions.hint')}>
          <UiTextarea
            size="sm"
            rows={5}
            maxLength={AGENT_EXTRA_INSTRUCTIONS_MAX_CHARS}
            value={extraInstructions}
            ariaLabel={t('settings.ai.agents.instructions')}
            onChange={(event) => setExtraInstructions(event.target.value)}
          />
        </SettingsField>
      </div>
    </CreateEditModalShell>
  );
};
