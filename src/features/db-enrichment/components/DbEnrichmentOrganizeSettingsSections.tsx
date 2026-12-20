import React from 'react';
import { DB_ENRICHMENT_EMBEDDING_MODELS, type DbEnrichmentSettings } from '../../../shared/api/contracts/db-enrichment';
import { FormField, FormSection, TEXT_MUTED_CLASS, UiSelect, UiSwitch, UiTextarea } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import { BoundedNumberInput } from './DbEnrichmentBoundedNumberInput';

type DbEnrichmentOrganizeSettingsSectionsProps = {
  settings: DbEnrichmentSettings;
  ignoredTokensText: string;
  onIgnoredTokensTextChange: (text: string) => void;
  update: (patch: (current: DbEnrichmentSettings) => DbEnrichmentSettings) => void;
};

type DomainNumberKey = 'minDomainSize' | 'maxDomainSize' | 'objectsPerPrompt' | 'termsPerDomain';
type DomainWeightKey = 'relationWeight' | 'dependencyWeight';
type DomainShareKey = 'housePrefixShare' | 'inferredConfidence';
type ExportNumberKey = 'translationBatchSize' | 'translationBatchChars' | 'diagramMaxTables';
type IndexNumberKey = 'batchSize' | 'maxTextChars' | 'defaultLimit';
type IndexShareKey = 'lexicalWeight' | 'minScore';

const DOMAIN_NUMBERS: ReadonlyArray<[DomainNumberKey, string, number, number]> = [
  ['minDomainSize', 'dbEnrichment.settings.domains.minDomainSize', 1, 100],
  ['maxDomainSize', 'dbEnrichment.settings.domains.maxDomainSize', 5, 2000],
  ['objectsPerPrompt', 'dbEnrichment.settings.domains.objectsPerPrompt', 5, 500],
  ['termsPerDomain', 'dbEnrichment.settings.domains.termsPerDomain', 0, 200],
];

/** Weights go from 0 to 10 in tenths; the form edits them as whole tenths. */
const DOMAIN_WEIGHTS: ReadonlyArray<[DomainWeightKey, string]> = [
  ['relationWeight', 'dbEnrichment.settings.domains.relationWeight'],
  ['dependencyWeight', 'dbEnrichment.settings.domains.dependencyWeight'],
];

const DOMAIN_SHARES: ReadonlyArray<[DomainShareKey, string]> = [
  ['housePrefixShare', 'dbEnrichment.settings.domains.housePrefixShare'],
  ['inferredConfidence', 'dbEnrichment.settings.domains.inferredConfidence'],
];

const EXPORT_NUMBERS: ReadonlyArray<[ExportNumberKey, string, number, number]> = [
  ['translationBatchSize', 'dbEnrichment.settings.export.translationBatchSize', 1, 200],
  ['translationBatchChars', 'dbEnrichment.settings.export.translationBatchChars', 500, 100000],
  ['diagramMaxTables', 'dbEnrichment.settings.export.diagramMaxTables', 1, 500],
];

const INDEX_NUMBERS: ReadonlyArray<[IndexNumberKey, string, number, number]> = [
  ['batchSize', 'dbEnrichment.settings.index.batchSize', 1, 64],
  ['maxTextChars', 'dbEnrichment.settings.index.maxTextChars', 100, 4000],
  ['defaultLimit', 'dbEnrichment.settings.index.defaultLimit', 1, 200],
];

/** Shares go from 0 to 1; the form edits them in percent. */
const INDEX_SHARES: ReadonlyArray<[IndexShareKey, string]> = [
  ['lexicalWeight', 'dbEnrichment.settings.index.lexicalWeight'],
  ['minScore', 'dbEnrichment.settings.index.minScore'],
];

/** #112 Phase 4c/5a — settings of the business domains and glossary, the search index, and the exports and their translation. */
export const DbEnrichmentOrganizeSettingsSections: React.FC<DbEnrichmentOrganizeSettingsSectionsProps> = ({
  settings,
  ignoredTokensText,
  onIgnoredTokensTextChange,
  update,
}) => {
  const t = useCultureT();
  const domains = settings.domains;
  const setDomains = (patch: Partial<DbEnrichmentSettings['domains']>) => update((current) => ({
    ...current,
    domains: { ...current.domains, ...patch },
  }));
  const setIndex = (patch: Partial<DbEnrichmentSettings['index']>) => update((current) => ({
    ...current,
    index: { ...current.index, ...patch },
  }));
  const setExport = (patch: Partial<DbEnrichmentSettings['export']>) => update((current) => ({
    ...current,
    export: { ...current.export, ...patch },
  }));

  return (
    <>
      <FormSection title={t('dbEnrichment.settings.section.domains')} tone="indigo">
        <div className="flex flex-col gap-2">
          <UiSwitch
            isSelected={domains.enabled}
            onChange={(selected) => setDomains({ enabled: selected })}
            label={t('dbEnrichment.settings.domains.enabled')}
            aria-label={t('dbEnrichment.settings.domains.enabled')}
          />
          <UiSwitch
            isSelected={domains.useModel}
            isDisabled={!domains.enabled}
            onChange={(selected) => setDomains({ useModel: selected })}
            label={t('dbEnrichment.settings.domains.useModel')}
            aria-label={t('dbEnrichment.settings.domains.useModel')}
          />
        </div>
        <p className={`mt-1 text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.domains.hint')}</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {DOMAIN_NUMBERS.map(([key, labelKey, min, max]) => (
            <FormField key={key} label={t(labelKey)} reserveHintSlot={false}>
              <BoundedNumberInput
                min={min}
                max={max}
                value={domains[key]}
                isDisabled={!domains.enabled}
                onCommit={(value) => setDomains({ [key]: value })}
                ariaLabel={t(labelKey)}
              />
            </FormField>
          ))}
          {DOMAIN_WEIGHTS.map(([key, labelKey]) => (
            <FormField key={key} label={t(labelKey)} hint={t('dbEnrichment.settings.domains.weightHint')} reserveHintSlot={false}>
              <BoundedNumberInput
                min={0}
                max={100}
                value={Math.round(domains[key] * 10)}
                isDisabled={!domains.enabled}
                onCommit={(tenths) => setDomains({ [key]: tenths / 10 })}
                ariaLabel={t(labelKey)}
              />
            </FormField>
          ))}
          {DOMAIN_SHARES.map(([key, labelKey]) => (
            <FormField key={key} label={t(labelKey)} reserveHintSlot={false}>
              <BoundedNumberInput
                min={0}
                max={100}
                value={Math.round(domains[key] * 100)}
                isDisabled={!domains.enabled}
                onCommit={(percent) => setDomains({ [key]: percent / 100 })}
                ariaLabel={t(labelKey)}
              />
            </FormField>
          ))}
        </div>
        <div className="mt-3">
          <FormField
            label={t('dbEnrichment.settings.domains.ignoredNameTokens')}
            hint={t('dbEnrichment.settings.domains.ignoredNameTokensHint')}
            reserveHintSlot={false}
          >
            <UiTextarea
              aiAssist={false}
              rows={4}
              dir="ltr"
              className="font-mono"
              value={ignoredTokensText}
              disabled={!domains.enabled}
              onChange={(event) => onIgnoredTokensTextChange(event.target.value)}
              ariaLabel={t('dbEnrichment.settings.domains.ignoredNameTokens')}
            />
          </FormField>
        </div>
      </FormSection>

      <FormSection title={t('dbEnrichment.settings.section.index')} tone="violet">
        <UiSwitch
          isSelected={settings.index.enabled}
          onChange={(selected) => setIndex({ enabled: selected })}
          label={t('dbEnrichment.settings.index.enabled')}
          aria-label={t('dbEnrichment.settings.index.enabled')}
        />
        <p className={`mt-1 text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.index.hint')}</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FormField label={t('dbEnrichment.settings.index.model')} hint={t('dbEnrichment.settings.index.modelHint')} reserveHintSlot={false} className="sm:col-span-3">
            <UiSelect
              size="sm"
              value={settings.index.modelId}
              isDisabled={!settings.index.enabled}
              onChange={(event) => setIndex({ modelId: event.target.value })}
              ariaLabel={t('dbEnrichment.settings.index.model')}
            >
              {DB_ENRICHMENT_EMBEDDING_MODELS.map((model) => (
                <option key={model.id} value={model.id}>
                  {t('dbEnrichment.settings.index.modelOption')
                    .replace('{label}', model.label)
                    .replace('{size}', String(model.sizeMb))
                    .replace('{dimensions}', String(model.dimensions))}
                </option>
              ))}
            </UiSelect>
          </FormField>
          {INDEX_NUMBERS.map(([key, labelKey, min, max]) => (
            <FormField key={key} label={t(labelKey)} reserveHintSlot={false}>
              <BoundedNumberInput
                min={min}
                max={max}
                value={settings.index[key]}
                isDisabled={!settings.index.enabled}
                onCommit={(value) => setIndex({ [key]: value })}
                ariaLabel={t(labelKey)}
              />
            </FormField>
          ))}
          {INDEX_SHARES.map(([key, labelKey]) => (
            <FormField key={key} label={t(labelKey)} reserveHintSlot={false}>
              <BoundedNumberInput
                min={0}
                max={100}
                value={Math.round(settings.index[key] * 100)}
                isDisabled={!settings.index.enabled}
                onCommit={(percent) => setIndex({ [key]: percent / 100 })}
                ariaLabel={t(labelKey)}
              />
            </FormField>
          ))}
        </div>
      </FormSection>

      <FormSection title={t('dbEnrichment.settings.section.export')} tone="cyan">
        <UiSwitch
          isSelected={settings.export.includeDefinitions}
          onChange={(selected) => setExport({ includeDefinitions: selected })}
          label={t('dbEnrichment.settings.export.includeDefinitions')}
          aria-label={t('dbEnrichment.settings.export.includeDefinitions')}
        />
        <p className={`mt-1 text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.settings.export.hint')}</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {EXPORT_NUMBERS.map(([key, labelKey, min, max]) => (
            <FormField key={key} label={t(labelKey)} reserveHintSlot={false}>
              <BoundedNumberInput
                min={min}
                max={max}
                value={settings.export[key]}
                onCommit={(value) => setExport({ [key]: value })}
                ariaLabel={t(labelKey)}
              />
            </FormField>
          ))}
        </div>
      </FormSection>
    </>
  );
};
