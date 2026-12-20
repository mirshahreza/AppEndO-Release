import React from 'react';
import type { DbEnrichmentSettings } from '../../../shared/api/contracts/db-enrichment';
import { FormField, FormSection, TEXT_MUTED_CLASS, UiSwitch } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import { BoundedNumberInput } from './DbEnrichmentBoundedNumberInput';

type SqlConsoleSettings = DbEnrichmentSettings['sqlConsole'];
type SwitchKey = 'useIndex' | 'tools' | 'validateSql' | 'reportAmbiguities';
type NumberKey = 'rankingThreshold' | 'objectsWithColumns' | 'termsInContext' | 'maxToolSteps' | 'sampleValuesLimit' | 'repairRounds' | 'verifiedExamples';

const P = 'dbEnrichment.settings.sqlConsole.';

const SWITCHES: ReadonlyArray<SwitchKey> = ['useIndex', 'tools', 'validateSql', 'reportAmbiguities'];

/** [key, min, max, the switch it depends on] */
const NUMBERS: ReadonlyArray<[NumberKey, number, number, SwitchKey | null]> = [
  ['rankingThreshold', 10, 5000, null],
  ['objectsWithColumns', 5, 500, null],
  ['termsInContext', 0, 50, 'useIndex'],
  ['maxToolSteps', 1, 10, 'tools'],
  ['sampleValuesLimit', 1, 200, 'tools'],
  ['repairRounds', 0, 3, 'validateSql'],
  ['verifiedExamples', 0, 10, null],
];

type DbEnrichmentSqlConsoleSettingsSectionProps = {
  settings: DbEnrichmentSettings;
  update: (patch: (current: DbEnrichmentSettings) => DbEnrichmentSettings) => void;
};

/** #112 Phase 5b/5c — how the SQL Console's assistant uses this database's knowledge. */
export const DbEnrichmentSqlConsoleSettingsSection: React.FC<DbEnrichmentSqlConsoleSettingsSectionProps> = ({ settings, update }) => {
  const t = useCultureT();
  const values = settings.sqlConsole;
  const set = (patch: Partial<SqlConsoleSettings>) => update((current) => ({
    ...current,
    sqlConsole: { ...current.sqlConsole, ...patch },
  }));

  return (
    <FormSection title={t('dbEnrichment.settings.section.sqlConsole')} tone="indigo">
      <div className="flex flex-col gap-2">
        {SWITCHES.map((key) => (
          <UiSwitch
            key={key}
            isSelected={values[key]}
            onChange={(selected) => set({ [key]: selected })}
            label={t(`${P}${key}`)}
            aria-label={t(`${P}${key}`)}
          />
        ))}
      </div>
      <p className={`mt-1 text-xs ${TEXT_MUTED_CLASS}`}>{t(`${P}hint`)}</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {NUMBERS.map(([key, min, max, dependsOn]) => (
          <FormField key={key} label={t(`${P}${key}`)} reserveHintSlot={false}>
            <BoundedNumberInput
              min={min}
              max={max}
              value={values[key]}
              isDisabled={dependsOn !== null && !values[dependsOn]}
              onCommit={(value) => set({ [key]: value })}
              ariaLabel={t(`${P}${key}`)}
            />
          </FormField>
        ))}
        <FormField label={t(`${P}knowledgeMinConfidence`)} reserveHintSlot={false}>
          <BoundedNumberInput
            min={0}
            max={100}
            value={Math.round(values.knowledgeMinConfidence * 100)}
            onCommit={(percent) => set({ knowledgeMinConfidence: percent / 100 })}
            ariaLabel={t(`${P}knowledgeMinConfidence`)}
          />
        </FormField>
        <FormField label={t(`${P}verifiedExampleMinSimilarity`)} reserveHintSlot={false}>
          <BoundedNumberInput
            min={0}
            max={100}
            value={Math.round(values.verifiedExampleMinSimilarity * 100)}
            isDisabled={values.verifiedExamples === 0}
            onCommit={(percent) => set({ verifiedExampleMinSimilarity: percent / 100 })}
            ariaLabel={t(`${P}verifiedExampleMinSimilarity`)}
          />
        </FormField>
      </div>
    </FormSection>
  );
};
