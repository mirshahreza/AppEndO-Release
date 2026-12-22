import React from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { FormField, FormSection, UiCheckbox, UiInput, UiSelect } from '../../../shared/ui';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import type { ConfigureDataApiQueryOptions } from '../lib/configureDataApiTypes';

type PresetOption = { id: string; label: string };

type DataApiQueryOptionsEditorProps = {
  queryOptions: ConfigureDataApiQueryOptions;
  supportsPaging: boolean;
  presetOptions?: readonly PresetOption[];
  onChange: (queryOptions: ConfigureDataApiQueryOptions) => void;
};

/** The parameter keeps its own left-to-right order, and never breaks, inside a right-to-left label. */
const LangParamLabel: React.FC<{ text: string }> = ({ text }) => {
  const [before, after] = text.split('{param}');
  return (
    <span>
      {before}
      {after === undefined ? null : (
        <>
          <bdi dir="ltr" className="whitespace-nowrap font-mono">?lang=</bdi>
          {after}
        </>
      )}
    </span>
  );
};

const toggleId = (ids: string[], id: string, checked: boolean): string[] => {
  const set = new Set(ids);
  if (checked) {
    set.add(id);
  } else {
    set.delete(id);
  }
  return [...set];
};

export const DataApiQueryOptionsEditor: React.FC<DataApiQueryOptionsEditorProps> = ({
  queryOptions,
  supportsPaging,
  presetOptions = [],
  onChange,
}) => {
  const t = useOptionalCultureT();

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <div className="md:col-span-2 flex flex-col gap-2">
        <UiCheckbox
          size="sm"
          checked={queryOptions.allowFilter}
          onChange={(event) => onChange({ ...queryOptions, allowFilter: event.target.checked })}
        >
          {t('dataStudio.dataApi.query.allowFilter')}
        </UiCheckbox>
        <UiCheckbox
          size="sm"
          checked={queryOptions.allowSort}
          onChange={(event) => onChange({ ...queryOptions, allowSort: event.target.checked })}
        >
          {t('dataStudio.dataApi.query.allowSort')}
        </UiCheckbox>
        <UiCheckbox
          size="sm"
          checked={queryOptions.allowLangParam}
          onChange={(event) => onChange({ ...queryOptions, allowLangParam: event.target.checked })}
        >
          <LangParamLabel text={t('dataStudio.dataApi.query.allowLang')} />
        </UiCheckbox>
      </div>

      {supportsPaging ? (
        <>
          <FormField label={t('dataStudio.dataApi.query.pageSize')}>
            <UiInput
              size="sm"
              type="number"
              ariaLabel={t('dataStudio.dataApi.query.pageSize')}
              value={String(queryOptions.defaultPageSize)}
              onChange={(event) => {
                const parsed = Number(event.target.value);
                onChange({
                  ...queryOptions,
                  defaultPageSize: Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 20,
                });
              }}
            />
          </FormField>
          <FormField label={t('dataStudio.dataApi.query.maxPageSize')}>
            <UiInput
              size="sm"
              type="number"
              ariaLabel={t('dataStudio.dataApi.query.maxPageSize')}
              value={String(queryOptions.maxPageSize)}
              onChange={(event) => {
                const parsed = Number(event.target.value);
                onChange({
                  ...queryOptions,
                  maxPageSize: Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 100,
                });
              }}
            />
          </FormField>
          <FormField
            label={t('dataStudio.dataApi.query.count')}
            hint={t('dataStudio.dataApi.query.countHint')}
          >
            <UiSelect
              size="sm"
              ariaLabel={t('dataStudio.dataApi.query.count')}
              value={queryOptions.listCountMode}
              onChange={(event) => {
                const value = event.target.value as typeof queryOptions.listCountMode;
                onChange({
                  ...queryOptions,
                  listCountMode: value,
                });
              }}
            >
              <option value="inherit">{t('dataStudio.dataApi.query.count.inherit')}</option>
              <option value="query">{t('dataStudio.dataApi.query.count.query')}</option>
              <option value="none">{t('dataStudio.dataApi.query.count.none')}</option>
              <option value="exact">{t('dataStudio.dataApi.query.count.exact')}</option>
            </UiSelect>
          </FormField>
          {queryOptions.listCountMode === 'query' ? (
            <div className="md:col-span-2">
              <UiCheckbox
                size="sm"
                checked={queryOptions.defaultIncludeCountWhenQuery}
                onChange={(event) => onChange({
                  ...queryOptions,
                  defaultIncludeCountWhenQuery: event.target.checked,
                })}
              >
                {t('dataStudio.dataApi.query.countWhenMissing')}
              </UiCheckbox>
            </div>
          ) : null}
        </>
      ) : null}

      {presetOptions.length > 0 ? (
        <FormSection title={t('dataStudio.listAccess.definitions.presets')} divided className="md:col-span-2">
          <div className="flex flex-col gap-3">
          <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.dataApi.query.presetsHint')}</p>
          <FormField label={t('dataStudio.dataApi.query.forced')}>
            <div className="flex flex-col gap-1.5">
              {presetOptions.map((preset) => (
                <UiCheckbox
                  key={`forced-${preset.id}`}
                  size="sm"
                  checked={queryOptions.forcedPresetIds.includes(preset.id)}
                  onChange={(event) => onChange({
                    ...queryOptions,
                    forcedPresetIds: toggleId(queryOptions.forcedPresetIds, preset.id, event.target.checked),
                  })}
                >
                  <span className="inline-flex flex-wrap items-baseline gap-x-2">
                    <bdi>{preset.label}</bdi>
                    <bdi className={cn('font-mono text-xs', TEXT_MUTED_CLASS)}>{preset.id}</bdi>
                  </span>
                </UiCheckbox>
              ))}
            </div>
          </FormField>
          <FormField
            label={t('dataStudio.dataApi.query.optional')}
            hint={t('dataStudio.dataApi.query.optionalHint')}
          >
            <div className="flex flex-col gap-1.5">
              {presetOptions.map((preset) => (
                <UiCheckbox
                  key={`client-${preset.id}`}
                  size="sm"
                  checked={queryOptions.clientPresetIds.includes(preset.id)}
                  onChange={(event) => onChange({
                    ...queryOptions,
                    clientPresetIds: toggleId(queryOptions.clientPresetIds, preset.id, event.target.checked),
                  })}
                >
                  {preset.label}
                </UiCheckbox>
              ))}
            </div>
          </FormField>
          </div>
        </FormSection>
      ) : null}
    </div>
  );
};
