import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { AppButton, FormField, SectionEmptyState, UiInput, UiSelect } from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import type { ConfigureDataApiComputedField } from '../lib/configureDataApiTypes';

const COMPUTED_KIND_OPTIONS = [
  { value: 'scalar_subquery', labelKey: 'dataStudio.dataApi.computed.kind.subquery' },
  { value: 'aggregate', labelKey: 'dataStudio.dataApi.computed.kind.aggregate' },
] as const;

const SQL_PLACEHOLDERS = '{{table}}  {{qualifiedTable}}  {{pk}}';

type DataApiComputedFieldsEditorProps = {
  computedFields: ConfigureDataApiComputedField[];
  onChange: (computedFields: ConfigureDataApiComputedField[]) => void;
};

const createComputedField = (): ConfigureDataApiComputedField => ({
  id: `computed_${Math.random().toString(36).slice(2, 9)}`,
  outputField: 'orderCount',
  kind: 'scalar_subquery',
  expression: '(SELECT COUNT(*) FROM orders o WHERE o.customer_id = {{qualifiedTable}}.{{pk}})',
});

export const DataApiComputedFieldsEditor: React.FC<DataApiComputedFieldsEditorProps> = ({
  computedFields,
  onChange,
}) => {
  const t = useOptionalCultureT();

  return (
    <div className="flex flex-col gap-3">
      <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>
        {t('dataStudio.dataApi.computed.intro')}
        {' '}
        <bdi dir="ltr" className="font-mono">{SQL_PLACEHOLDERS}</bdi>
      </p>

      {computedFields.length === 0 ? (
        <SectionEmptyState>{t('dataStudio.dataApi.computed.empty')}</SectionEmptyState>
      ) : null}

      {computedFields.map((field) => (
        <div key={field.id} className={cn('border-b pb-3', BORDER_DEFAULT_CLASS)}>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <FormField label={t('dataStudio.dataApi.computed.output')}>
              <UiInput
                size="sm"
                autoDir={false}
                dir="ltr"
                ariaLabel={t('dataStudio.dataApi.computed.output')}
                value={field.outputField}
                onChange={(event) => onChange(
                  computedFields.map((item) => (
                    item.id === field.id ? { ...item, outputField: event.target.value } : item
                  )),
                )}
              />
            </FormField>
            <FormField label={t('dataStudio.dataApi.computed.kind')}>
              <UiSelect
                size="sm"
                ariaLabel={t('dataStudio.dataApi.computed.kind')}
                value={field.kind}
                onChange={(event) => {
                  const kind = event.target.value as ConfigureDataApiComputedField['kind'];
                  onChange(
                    computedFields.map((item) => (
                      item.id === field.id ? { ...item, kind } : item
                    )),
                  );
                }}
              >
                {COMPUTED_KIND_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(option.labelKey)}
                  </option>
                ))}
                {field.kind === 'json_path' ? (
                  <option value="json_path">{t('dataStudio.dataApi.computed.kind.jsonPath')}</option>
                ) : null}
              </UiSelect>
            </FormField>
            <FormField label={t('dataStudio.dataApi.computed.expression')} className="md:col-span-2">
              <UiInput
                size="sm"
                autoDir={false}
                dir="ltr"
                className="w-full min-w-0 font-mono"
                ariaLabel={t('dataStudio.dataApi.computed.expression')}
                value={field.expression}
                onChange={(event) => onChange(
                  computedFields.map((item) => (
                    item.id === field.id ? { ...item, expression: event.target.value } : item
                  )),
                )}
              />
            </FormField>
          </div>
          <div className="mt-3 flex justify-end">
            <AppButton
              type="button"
              intent="destructive-soft"
              size="sm"
              onClick={() => onChange(computedFields.filter((item) => item.id !== field.id))}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('dataStudio.dataApi.computed.remove')}
            </AppButton>
          </div>
        </div>
      ))}

      <AppButton
        type="button"
        intent="secondary"
        size="sm"
        className="self-start"
        onClick={() => onChange([...computedFields, createComputedField()])}
      >
        <Plus className="h-3.5 w-3.5" />
        {t('dataStudio.dataApi.computed.add')}
      </AppButton>
    </div>
  );
};
