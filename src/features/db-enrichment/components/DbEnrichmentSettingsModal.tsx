import React, { useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import {
  DEFAULT_DB_ENRICHMENT_SETTINGS,
  type DbEnrichmentKnowledgeLanguage,
  type DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import { isAiModelChatCapable } from '../../../shared/api/contracts/ai/constants';
import { useAvailableAiModelsQuery } from '../../../shared/api/queries/aiModels';
import {
  formatDbEnrichmentError,
  useDbEnrichmentSettingsQuery,
  useSaveDbEnrichmentSettingsMutation,
} from '../../../shared/api/queries/dbEnrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  FormSection,
  UiCheckbox,
  UiSelect,
  UiSwitch,
  UiTextarea,
  showAppFeedbackToast,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  TYPE_CAPTION_CLASS,
} from '../../../shared/ui';
import { DbEnrichmentLimitFields } from './DbEnrichmentLimitFields';
import { BoundedNumberInput } from './DbEnrichmentBoundedNumberInput';
import { DbEnrichmentOrganizeSettingsSections } from './DbEnrichmentOrganizeSettingsSections';
import { DbEnrichmentSqlConsoleSettingsSection } from './DbEnrichmentSqlConsoleSettingsSection';

const LANGUAGES: DbEnrichmentKnowledgeLanguage[] = ['en', 'fa', 'ar'];

/** Settings as the form edits them: lists as text, shares (0–1) as whole percents. */
type SettingsForm = {
  settings: DbEnrichmentSettings;
  outOfScopeText: string;
  /** Name tokens skipped when a domain is read from a name, one per line. */
  ignoredTokensText: string;
};

const toForm = (settings: DbEnrichmentSettings): SettingsForm => ({
  settings,
  outOfScopeText: settings.harvest.outOfScopePatterns.join('\n'),
  ignoredTokensText: settings.domains.ignoredNameTokens.join('\n'),
});

const splitLines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean);

/** Returns the first pattern that is not a valid regular expression, or null. Exported for tests. */
export const findInvalidPattern = (patterns: ReadonlyArray<string>): string | null => {
  for (const pattern of patterns) {
    try {
      new RegExp(pattern, 'i');
    } catch {
      return pattern;
    }
  }
  return null;
};

type DbEnrichmentSettingsModalProps = {
  dataSource: DataSourceRecord | null;
  onClose: () => void;
};

/** #112 — per data source settings: nothing the engine weighs or limits is fixed in code. */
export const DbEnrichmentSettingsModal: React.FC<DbEnrichmentSettingsModalProps> = ({ dataSource, onClose }) => {
  const t = useCultureT();
  const open = Boolean(dataSource);
  const dataSourceId = dataSource?.id ?? '';
  const settingsQuery = useDbEnrichmentSettingsQuery(dataSourceId, { enabled: open });
  const modelsQuery = useAvailableAiModelsQuery(open);
  const saveMutation = useSaveDbEnrichmentSettingsMutation(dataSourceId);
  const [form, setForm] = useState<SettingsForm | null>(null);

  useEffect(() => {
    if (!open) {
      setForm(null);
      return;
    }
    if (settingsQuery.data && !form) {
      setForm(toForm(settingsQuery.data));
    }
  }, [form, open, settingsQuery.data]);

  const chatModels = useMemo(
    () => (modelsQuery.data?.models ?? []).filter((model) => isAiModelChatCapable(model)),
    [modelsQuery.data?.models],
  );

  if (!open || !dataSource) {
    return null;
  }

  const settings = form?.settings;
  const update = (patch: (current: DbEnrichmentSettings) => DbEnrichmentSettings) => {
    setForm((current) => (current ? { ...current, settings: patch(current.settings) } : current));
  };
  const invalidPattern = form ? findInvalidPattern(splitLines(form.outOfScopeText)) : null;

  const handleSave = () => {
    if (!form || invalidPattern) return;
    const next: DbEnrichmentSettings = {
      ...form.settings,
      harvest: { ...form.settings.harvest, outOfScopePatterns: splitLines(form.outOfScopeText) },
      domains: { ...form.settings.domains, ignoredNameTokens: [...new Set(splitLines(form.ignoredTokensText).map((token) => token.toLowerCase()))] },
    };
    saveMutation.mutate(next, {
      onSuccess: () => {
        showAppFeedbackToast(t('dbEnrichment.settings.saved'), { type: 'success' });
        onClose();
      },
      onError: (error) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' }),
    });
  };

  const toggleModel = (modelId: string, checked: boolean) => update((current) => ({
    ...current,
    allowedModelIds: checked
      ? [...current.allowedModelIds.filter((id) => id !== modelId), modelId]
      : current.allowedModelIds.filter((id) => id !== modelId),
  }));

  const readinessField = (key: keyof DbEnrichmentSettings['readiness'], labelKey: string) => (
    <FormField label={t(labelKey)} reserveHintSlot={false}>
      <BoundedNumberInput
        min={0}
        max={100}
        value={settings ? Math.round(settings.readiness[key] * 100) : 0}
        onCommit={(percent) => update((current) => ({ ...current, readiness: { ...current.readiness, [key]: percent / 100 } }))}
        ariaLabel={t(labelKey)}
      />
    </FormField>
  );

  return (
    <CreateEditModalShell
      size="3xl"
      title={<span className="truncate">{t('dbEnrichment.settings.title').replace('{name}', dataSource.name)}</span>}
      ariaLabel={t('dbEnrichment.settings.title').replace('{name}', dataSource.name)}
      gradient={false}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <div className="flex w-full items-center gap-2">
          <AppButton
            intent="secondary"
            size="sm"
            disabled={!form}
            onClick={() => setForm(toForm(DEFAULT_DB_ENRICHMENT_SETTINGS))}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t('dbEnrichment.settings.restoreDefaults')}
          </AppButton>
          <span className="flex-1" />
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('dbEnrichment.questions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            disabled={!form || Boolean(invalidPattern) || saveMutation.isPending}
            onClick={handleSave}
          >
            <Check className="h-3.5 w-3.5" />
            {t('dbEnrichment.settings.save')}
          </AppButton>
        </div>
      )}
    >
      {!settings ? (
        <div className="flex h-40 items-center justify-center text-sm text-slate-400">
          {settingsQuery.isError ? formatDbEnrichmentError(settingsQuery.error) : t('dbEnrichment.overview.loading')}
        </div>
      ) : (
        <div className="flex flex-col gap-5" data-testid="db-enrichment-settings">
          <FormSection title={t('dbEnrichment.settings.section.models')} tone="violet">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={t('dbEnrichment.settings.language')} hint={t('dbEnrichment.settings.languageHint')} reserveHintSlot={false}>
                <UiSelect
                  size="sm"
                  value={settings.knowledgeLanguage}
                  onChange={(event) => update((current) => ({ ...current, knowledgeLanguage: event.target.value as DbEnrichmentKnowledgeLanguage }))}
                  ariaLabel={t('dbEnrichment.settings.language')}
                >
                  {LANGUAGES.map((language) => (
                    <option key={language} value={language}>{t(`dbEnrichment.settings.language.${language}`)}</option>
                  ))}
                </UiSelect>
              </FormField>
              <div className="flex items-end pb-1">
                <UiSwitch
                  isSelected={settings.sendRowDataToModels}
                  onChange={(selected) => update((current) => ({ ...current, sendRowDataToModels: selected }))}
                  label={t('dbEnrichment.settings.sendRowData')}
                  aria-label={t('dbEnrichment.settings.sendRowData')}
                />
              </div>
            </div>
            <p className={`mt-1 ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.sendRowDataHint')}</p>
            <div className="mt-3">
              <p className={`text-xs font-semibold ${TEXT_STRONG_CLASS}`}>{t('dbEnrichment.settings.allowedModels')}</p>
              <p className={`${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.allowedModelsHint')}</p>
              {chatModels.length === 0 ? (
                <p className="mt-1 text-xs text-amber-700">{t('dbEnrichment.enrich.noChatModel')}</p>
              ) : (
                <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {chatModels.map((model) => (
                    <UiCheckbox
                      key={model.id}
                      checked={settings.allowedModelIds.includes(model.id)}
                      onChange={(event) => toggleModel(model.id, event.target.checked)}
                      ariaLabel={model.name}
                    >
                      <span className="text-xs">{model.name}</span>
                    </UiCheckbox>
                  ))}
                </div>
              )}
            </div>
          </FormSection>

          <FormSection title={t('dbEnrichment.settings.section.profiling')} tone="cyan">
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <UiSwitch
                isSelected={settings.profiling.enabled}
                onChange={(selected) => update((current) => ({ ...current, profiling: { ...current.profiling, enabled: selected } }))}
                label={t('dbEnrichment.settings.profilingEnabled')}
                aria-label={t('dbEnrichment.settings.profilingEnabled')}
              />
              <UiSwitch
                isSelected={settings.profiling.includeViews}
                isDisabled={!settings.profiling.enabled}
                onChange={(selected) => update((current) => ({ ...current, profiling: { ...current.profiling, includeViews: selected } }))}
                label={t('dbEnrichment.settings.includeViews')}
                aria-label={t('dbEnrichment.settings.includeViews')}
              />
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField label={t('dbEnrichment.settings.sampleRows')} hint={t('dbEnrichment.settings.sampleRowsHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={100}
                  max={1_000_000}
                  value={settings.profiling.sampleRows}
                  isDisabled={!settings.profiling.enabled}
                  onCommit={(value) => update((current) => ({ ...current, profiling: { ...current.profiling, sampleRows: value } }))}
                  ariaLabel={t('dbEnrichment.settings.sampleRows')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.maxDistinct')} hint={t('dbEnrichment.settings.maxDistinctHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={2}
                  max={500}
                  value={settings.profiling.maxDistinctValues}
                  isDisabled={!settings.profiling.enabled}
                  onCommit={(value) => update((current) => ({ ...current, profiling: { ...current.profiling, maxDistinctValues: value } }))}
                  ariaLabel={t('dbEnrichment.settings.maxDistinct')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.concurrency')} hint={t('dbEnrichment.settings.concurrencyHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={1}
                  max={32}
                  value={settings.harvest.concurrency}
                  onCommit={(value) => update((current) => ({ ...current, harvest: { ...current.harvest, concurrency: value } }))}
                  ariaLabel={t('dbEnrichment.settings.concurrency')}
                />
              </FormField>
            </div>
          </FormSection>

          <FormSection title={t('dbEnrichment.settings.section.relations')} tone="indigo">
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <UiSwitch
                isSelected={settings.relations.inferFromNames}
                onChange={(selected) => update((current) => ({ ...current, relations: { ...current.relations, inferFromNames: selected } }))}
                label={t('dbEnrichment.settings.inferFromNames')}
                aria-label={t('dbEnrichment.settings.inferFromNames')}
              />
              <UiSwitch
                isSelected={settings.relations.inferFromDefinitions}
                onChange={(selected) => update((current) => ({ ...current, relations: { ...current.relations, inferFromDefinitions: selected } }))}
                label={t('dbEnrichment.settings.inferFromDefinitions')}
                aria-label={t('dbEnrichment.settings.inferFromDefinitions')}
              />
              <UiSwitch
                isSelected={settings.probes.enabled}
                onChange={(selected) => update((current) => ({ ...current, probes: { ...current.probes, enabled: selected } }))}
                label={t('dbEnrichment.settings.probesEnabled')}
                aria-label={t('dbEnrichment.settings.probesEnabled')}
              />
            </div>
            <p className={`mt-1 ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.probesHint')}</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={t('dbEnrichment.settings.minInclusion')} hint={t('dbEnrichment.settings.minInclusionHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={0}
                  max={100}
                  value={Math.round(settings.relations.minInclusionRatio * 100)}
                  isDisabled={!settings.probes.enabled}
                  onCommit={(percent) => update((current) => ({ ...current, relations: { ...current.relations, minInclusionRatio: percent / 100 } }))}
                  ariaLabel={t('dbEnrichment.settings.minInclusion')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.probeValues')} hint={t('dbEnrichment.settings.probeValuesHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={10}
                  max={100_000}
                  value={settings.relations.probeDistinctValues}
                  isDisabled={!settings.probes.enabled}
                  onCommit={(value) => update((current) => ({ ...current, relations: { ...current.relations, probeDistinctValues: value } }))}
                  ariaLabel={t('dbEnrichment.settings.probeValues')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.probeTimeout')} hint={t('dbEnrichment.settings.probeTimeoutHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={1}
                  max={300}
                  value={Math.round(settings.probes.timeoutMs / 1000)}
                  isDisabled={!settings.probes.enabled}
                  onCommit={(seconds) => update((current) => ({ ...current, probes: { ...current.probes, timeoutMs: seconds * 1000 } }))}
                  ariaLabel={t('dbEnrichment.settings.probeTimeout')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.probeConcurrency')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={1}
                  max={16}
                  value={settings.probes.concurrency}
                  isDisabled={!settings.probes.enabled}
                  onCommit={(value) => update((current) => ({ ...current, probes: { ...current.probes, concurrency: value } }))}
                  ariaLabel={t('dbEnrichment.settings.probeConcurrency')}
                />
              </FormField>
            </div>
          </FormSection>

          <FormSection title={t('dbEnrichment.settings.section.queryLog')} tone="cyan">
            <UiSwitch
              isSelected={settings.queryLog.enabled}
              onChange={(selected) => update((current) => ({ ...current, queryLog: { ...current.queryLog, enabled: selected } }))}
              label={t('dbEnrichment.settings.queryLogEnabled')}
              aria-label={t('dbEnrichment.settings.queryLogEnabled')}
            />
            <p className={`mt-1 text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.queryLogHint')}</p>
            <div className="mt-2">
              <UiSwitch
                isSelected={settings.relations.inferFromQueryLog}
                isDisabled={!settings.queryLog.enabled}
                onChange={(selected) => update((current) => ({ ...current, relations: { ...current.relations, inferFromQueryLog: selected } }))}
                label={t('dbEnrichment.settings.inferFromQueryLog')}
                aria-label={t('dbEnrichment.settings.inferFromQueryLog')}
              />
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField label={t('dbEnrichment.settings.queryLogMaxQueries')} hint={t('dbEnrichment.settings.queryLogMaxQueriesHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={10}
                  max={5000}
                  value={settings.queryLog.maxQueries}
                  isDisabled={!settings.queryLog.enabled}
                  onCommit={(value) => update((current) => ({ ...current, queryLog: { ...current.queryLog, maxQueries: value } }))}
                  ariaLabel={t('dbEnrichment.settings.queryLogMaxQueries')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.queryLogWindowDays')} hint={t('dbEnrichment.settings.queryLogWindowDaysHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={1}
                  max={365}
                  value={settings.queryLog.windowDays}
                  isDisabled={!settings.queryLog.enabled}
                  onCommit={(value) => update((current) => ({ ...current, queryLog: { ...current.queryLog, windowDays: value } }))}
                  ariaLabel={t('dbEnrichment.settings.queryLogWindowDays')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.suggestQuestions')} hint={t('dbEnrichment.settings.suggestQuestionsHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={0}
                  max={200}
                  value={settings.queryLog.suggestQuestions}
                  isDisabled={!settings.queryLog.enabled}
                  onCommit={(value) => update((current) => ({ ...current, queryLog: { ...current.queryLog, suggestQuestions: value } }))}
                  ariaLabel={t('dbEnrichment.settings.suggestQuestions')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.queryExecutionsWeight')} hint={t('dbEnrichment.settings.queryExecutionsWeightHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={0}
                  max={100}
                  value={Math.round(settings.importanceWeights.queryExecutions * 100)}
                  isDisabled={!settings.queryLog.enabled}
                  onCommit={(percent) => update((current) => ({ ...current, importanceWeights: { ...current.importanceWeights, queryExecutions: percent / 100 } }))}
                  ariaLabel={t('dbEnrichment.settings.queryExecutionsWeight')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.minQueryLogExecutions')} hint={t('dbEnrichment.settings.minQueryLogExecutionsHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={1}
                  max={1_000_000}
                  value={settings.relations.minQueryLogExecutions}
                  isDisabled={!settings.queryLog.enabled || !settings.relations.inferFromQueryLog}
                  onCommit={(value) => update((current) => ({ ...current, relations: { ...current.relations, minQueryLogExecutions: value } }))}
                  ariaLabel={t('dbEnrichment.settings.minQueryLogExecutions')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.queryLogJoinConfidence')} hint={t('dbEnrichment.settings.queryLogJoinConfidenceHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={0}
                  max={100}
                  value={Math.round(settings.confidenceByBasis.query_log_join * 100)}
                  isDisabled={!settings.queryLog.enabled || !settings.relations.inferFromQueryLog}
                  onCommit={(percent) => update((current) => ({ ...current, confidenceByBasis: { ...current.confidenceByBasis, query_log_join: percent / 100 } }))}
                  ariaLabel={t('dbEnrichment.settings.queryLogJoinConfidence')}
                />
              </FormField>
            </div>
          </FormSection>

          <FormSection title={t('dbEnrichment.settings.section.definitions')} tone="slate">
            <UiSwitch
              isSelected={settings.describe.describeRoutines}
              onChange={(selected) => update((current) => ({ ...current, describe: { ...current.describe, describeRoutines: selected } }))}
              label={t('dbEnrichment.settings.describeRoutines')}
              aria-label={t('dbEnrichment.settings.describeRoutines')}
            />
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={t('dbEnrichment.settings.maxDefinitionChars')} hint={t('dbEnrichment.settings.maxDefinitionCharsHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={1000}
                  max={200_000}
                  value={settings.describe.maxDefinitionChars}
                  onCommit={(value) => update((current) => ({ ...current, describe: { ...current.describe, maxDefinitionChars: value } }))}
                  ariaLabel={t('dbEnrichment.settings.maxDefinitionChars')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.groundingDiscount')} hint={t('dbEnrichment.settings.groundingDiscountHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={0}
                  max={100}
                  value={Math.round(settings.describe.groundingFailureDiscount * 100)}
                  onCommit={(percent) => update((current) => ({ ...current, describe: { ...current.describe, groundingFailureDiscount: percent / 100 } }))}
                  ariaLabel={t('dbEnrichment.settings.groundingDiscount')}
                />
              </FormField>
            </div>
          </FormSection>

          <FormSection title={t('dbEnrichment.settings.section.routing')} tone="violet">
            <FormField label={t('dbEnrichment.settings.routingStrategy')} hint={t('dbEnrichment.settings.routingStrategyHint')} reserveHintSlot={false}>
              <UiSelect
                size="sm"
                value={settings.routing.strategy}
                onChange={(event) => update((current) => ({
                  ...current,
                  routing: { ...current.routing, strategy: event.target.value as DbEnrichmentSettings['routing']['strategy'] },
                }))}
                ariaLabel={t('dbEnrichment.settings.routingStrategy')}
              >
                <option value="cheapest-first">{t('dbEnrichment.settings.routing.cheapestFirst')}</option>
                <option value="single">{t('dbEnrichment.settings.routing.single')}</option>
              </UiSelect>
            </FormField>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
              {([
                ['upgradeOnInvalid', 'dbEnrichment.settings.upgradeOnInvalid'],
                ['upgradeOnUngrounded', 'dbEnrichment.settings.upgradeOnUngrounded'],
                ['upgradeOnDisagreement', 'dbEnrichment.settings.upgradeOnDisagreement'],
              ] as const).map(([key, labelKey]) => (
                <UiSwitch
                  key={key}
                  isSelected={settings.routing[key]}
                  isDisabled={settings.routing.strategy === 'single'}
                  onChange={(selected) => update((current) => ({ ...current, routing: { ...current.routing, [key]: selected } }))}
                  label={t(labelKey)}
                  aria-label={t(labelKey)}
                />
              ))}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={t('dbEnrichment.settings.heavyDefinitionChars')} hint={t('dbEnrichment.settings.heavyDefinitionCharsHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={1000}
                  max={200_000}
                  value={settings.routing.heavyDefinitionChars}
                  isDisabled={settings.routing.strategy === 'single'}
                  onCommit={(value) => update((current) => ({ ...current, routing: { ...current.routing, heavyDefinitionChars: value } }))}
                  ariaLabel={t('dbEnrichment.settings.heavyDefinitionChars')}
                />
              </FormField>
            </div>
          </FormSection>

          <FormSection title={t('dbEnrichment.settings.section.limits')} tone="rose">
            <p className={`mb-2 ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.limitsHint')}</p>
            <DbEnrichmentLimitFields
              limits={settings.limits}
              onChange={(limits) => update((current) => ({ ...current, limits }))}
            />
          </FormSection>

          <FormSection title={t('dbEnrichment.settings.section.estimate')} tone="cyan">
            <p className={`mb-2 ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.estimateHint')}</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([
                ['promptTokensPerCall', 'dbEnrichment.settings.estimate.promptTokensPerCall', 0, 100_000],
                ['inputTokensPerColumn', 'dbEnrichment.settings.estimate.inputTokensPerColumn', 0, 10_000],
                ['outputTokensPerColumn', 'dbEnrichment.settings.estimate.outputTokensPerColumn', 0, 10_000],
                ['outputTokensPerDefinition', 'dbEnrichment.settings.estimate.outputTokensPerDefinition', 0, 100_000],
                ['charsPerToken', 'dbEnrichment.settings.estimate.charsPerToken', 1, 10],
                ['secondsPerModelCall', 'dbEnrichment.settings.estimate.secondsPerModelCall', 1, 600],
                ['columnsPerUnharvestedTable', 'dbEnrichment.settings.estimate.columnsPerUnharvestedTable', 1, 1000],
                ['historyRuns', 'dbEnrichment.settings.estimate.historyRuns', 0, 50],
              ] as const).map(([key, labelKey, min, max]) => (
                <FormField key={key} label={t(labelKey)} reserveHintSlot={false}>
                  <BoundedNumberInput
                    min={min}
                    max={max}
                    value={Math.round(settings.estimate[key])}
                    onCommit={(value) => update((current) => ({ ...current, estimate: { ...current.estimate, [key]: value } }))}
                    ariaLabel={t(labelKey)}
                  />
                </FormField>
              ))}
            </div>
          </FormSection>

          <FormSection title={t('dbEnrichment.settings.section.scope')} tone="amber">
            <FormField
              label={t('dbEnrichment.settings.outOfScope')}
              hint={t('dbEnrichment.settings.outOfScopeHint')}
              error={invalidPattern ? t('dbEnrichment.settings.invalidPattern').replace('{pattern}', invalidPattern) : null}
              invalid={Boolean(invalidPattern)}
              reserveHintSlot={false}
            >
              <UiTextarea
                aiAssist={false}
                rows={6}
                dir="ltr"
                className="font-mono"
                value={form?.outOfScopeText ?? ''}
                onChange={(event) => setForm((current) => (current ? { ...current, outOfScopeText: event.target.value } : current))}
                ariaLabel={t('dbEnrichment.settings.outOfScope')}
              />
            </FormField>
          </FormSection>

          <FormSection title={t('dbEnrichment.settings.section.review')} tone="indigo">
            <UiSwitch
              isSelected={settings.review.propagateAnswers}
              onChange={(selected) => update((current) => ({ ...current, review: { ...current.review, propagateAnswers: selected } }))}
              label={t('dbEnrichment.settings.propagateAnswers')}
              aria-label={t('dbEnrichment.settings.propagateAnswers')}
            />
            <p className={`mt-1 text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.propagateAnswersHint')}</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField label={t('dbEnrichment.settings.questionMinImportance')} hint={t('dbEnrichment.settings.questionMinImportanceHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={0}
                  max={100}
                  value={Math.round(settings.review.questionMinImportance * 100)}
                  onCommit={(percent) => update((current) => ({ ...current, review: { ...current.review, questionMinImportance: percent / 100 } }))}
                  ariaLabel={t('dbEnrichment.settings.questionMinImportance')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.propagationDepth')} hint={t('dbEnrichment.settings.propagationDepthHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={1}
                  max={10}
                  value={settings.review.propagationDepth}
                  isDisabled={!settings.review.propagateAnswers}
                  onCommit={(depth) => update((current) => ({ ...current, review: { ...current.review, propagationDepth: depth } }))}
                  ariaLabel={t('dbEnrichment.settings.propagationDepth')}
                />
              </FormField>
              <FormField label={t('dbEnrichment.settings.propagatedConfidence')} hint={t('dbEnrichment.settings.propagatedConfidenceHint')} reserveHintSlot={false}>
                <BoundedNumberInput
                  min={0}
                  max={100}
                  value={Math.round(settings.confidenceByBasis.answer_propagated * 100)}
                  isDisabled={!settings.review.propagateAnswers}
                  onCommit={(percent) => update((current) => ({
                    ...current,
                    confidenceByBasis: { ...current.confidenceByBasis, answer_propagated: percent / 100 },
                  }))}
                  ariaLabel={t('dbEnrichment.settings.propagatedConfidence')}
                />
              </FormField>
            </div>
          </FormSection>

          <DbEnrichmentOrganizeSettingsSections
            settings={settings}
            ignoredTokensText={form?.ignoredTokensText ?? ''}
            onIgnoredTokensTextChange={(text) => setForm((current) => (current ? { ...current, ignoredTokensText: text } : current))}
            update={update}
          />

          <DbEnrichmentSqlConsoleSettingsSection settings={settings} update={update} />

          <FormSection title={t('dbEnrichment.settings.section.readiness')} tone="emerald">
            <p className={`${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.readinessHint')}</p>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {readinessField('usableCoverage', 'dbEnrichment.settings.usableCoverage')}
              {readinessField('usableConfidence', 'dbEnrichment.settings.usableConfidence')}
              {readinessField('completeCoverage', 'dbEnrichment.settings.completeCoverage')}
              {readinessField('completeConfidence', 'dbEnrichment.settings.completeConfidence')}
              {readinessField('criticalImportance', 'dbEnrichment.settings.criticalImportance')}
            </div>
          </FormSection>
        </div>
      )}
    </CreateEditModalShell>
  );
};
