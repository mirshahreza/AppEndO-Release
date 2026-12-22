import React, { useMemo } from 'react';
import { cn } from '../../lib/utils';
import { FormField, UiCheckboxChoice, UiInput, UiSelect, UiTextarea } from '../ui/index';
import { TEXT_DEFAULT_CLASS } from '../ui/neutralTones';
import { isAttributeValueItemEditable } from '../api/contracts/attributes/editPolicy';
import { isSystemManagedUserAttributeKey } from '../api/contracts/attributes/builtInAttributes';
import type { AttributeValueItem } from '../api/contracts/attributes/types';
import { getAttributeFieldLabel } from '../api/queries/attributeValues';
import { useBaseInfoOptionsQuery } from '../api/queries/base-info';
import { useOptionalCulture, useOptionalCultureT } from '../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';

const toStringValue = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  return String(value);
};

const toBooleanValue = (value: unknown): boolean => {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1 || value === '1') return true;
  return false;
};

const toJsonValue = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return '';
  }
};

const toStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item));
};

const resolveBaseInfoRootId = (definition: AttributeValueItem['settingsAttribute']): string | null => {
  if (definition.source_type === 'BASE_INFO') {
    return definition.base_info_root_id;
  }
  return null;
};

type AttributeFieldProps = {
  item: AttributeValueItem;
  value: unknown;
  disabled?: boolean;
  readOnly?: boolean;
  onValueChange: (settingsAttributeId: number, value: unknown) => void;
};

const AttributeField: React.FC<AttributeFieldProps> = ({
  item,
  value,
  disabled = false,
  readOnly = false,
  onValueChange,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const definition = item.settingsAttribute;
  const label = getAttributeFieldLabel(item, t);
  const requiredMark = definition.is_required ? ' *' : '';
  const baseInfoRootId = resolveBaseInfoRootId(definition);
  const optionsQuery = useBaseInfoOptionsQuery(baseInfoRootId);
  const options = optionsQuery.data ?? [];
  const fieldDisabled = disabled || readOnly;
  const labelWithMax = definition.max_selections === null
    ? label
    : interpolateOperationsTemplate(t('sharedUi.attributes.labelWithMax'), {
      label,
      max: definition.max_selections.toLocaleString(locale),
    });
  const optionsError = optionsQuery.isError
    ? formatDeleteErrorMessage(optionsQuery.error, t, 'sharedUi.attributes.optionsLoadFailed')
    : null;

  if (baseInfoRootId) {
    if (definition.cardinality === 'multi') {
      const selected = toStringArray(value);
      const max = definition.max_selections;
      const atMax = max !== null && selected.length >= max;

      return (
        <FormField label={labelWithMax} required={definition.is_required}>
          {optionsQuery.isLoading ? (
            <p className="text-xs text-slate-400 ps-[4px]">{t('sharedUi.attributes.loadingOptions')}</p>
          ) : optionsError ? (
            <p role="alert" className="text-xs font-semibold text-rose-600 ps-[4px]"><bdi>{optionsError}</bdi></p>
          ) : options.length === 0 ? (
            <p className="text-xs text-slate-400 ps-[4px]">{t('sharedUi.attributes.noOptions')}</p>
          ) : (
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {options.map((option) => {
                const checked = selected.includes(option.id);
                const optionDisabled = fieldDisabled || (!checked && atMax);
                return (
                  <UiCheckboxChoice
                    key={option.id}
                    checked={checked}
                    disabled={optionDisabled}
                    onChange={(nextChecked) => {
                      const next = nextChecked
                        ? [...selected, option.id]
                        : selected.filter((code) => code !== option.id);
                      onValueChange(definition.id, next);
                    }}
                    className={cn(
                      'rounded-md px-2 py-1.5 text-sm transition-colors',
                      TEXT_DEFAULT_CLASS,
                      checked ? 'bg-indigo-50/80' : 'hover:bg-surface-panel-muted',
                      optionDisabled && 'cursor-not-allowed opacity-60',
                    )}
                  >
                    {option.label}
                  </UiCheckboxChoice>
                );
              })}
            </div>
          )}
        </FormField>
      );
    }

    return (
      <FormField label={label} required={definition.is_required} error={optionsError}>
        <UiSelect
          size="sm"
          value={toStringValue(value)}
          disabled={fieldDisabled || optionsQuery.isLoading}
          onChange={(e) => onValueChange(definition.id, e.target.value || null)}
        >
          <option value="">{optionsQuery.isLoading
            ? t('grid.loadingEllipsis')
            : interpolateOperationsTemplate(t('sharedUi.attributes.select'), { label })}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>{option.label}</option>
          ))}
        </UiSelect>
      </FormField>
    );
  }

  if (definition.cardinality === 'multi') {
    const selected = toStringArray(value);

    return (
      <FormField label={labelWithMax} required={definition.is_required}>
        <UiTextarea
          size="sm"
          autoDir={false}
          rows={3}
          disabled={fieldDisabled}
          value={selected.join('\n')}
          placeholder={t('sharedUi.attributes.oneValuePerLine')}
          className="font-mono"
          onChange={(e) => {
            const lines = e.target.value
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean);
            if (definition.data_type === 'number') {
              onValueChange(definition.id, lines.map((line) => Number(line)));
              return;
            }
            onValueChange(definition.id, lines);
          }}
        />
      </FormField>
    );
  }

  if (definition.data_type === 'boolean') {
    return (
      <UiCheckboxChoice
        checked={toBooleanValue(value)}
        disabled={fieldDisabled}
        onChange={(checked) => onValueChange(definition.id, checked)}
        className={cn(
          'rounded-md px-2 py-1.5 text-sm transition-colors',
          TEXT_DEFAULT_CLASS,
          toBooleanValue(value) ? 'bg-indigo-50/80' : 'hover:bg-surface-panel-muted',
          fieldDisabled && 'cursor-not-allowed opacity-60',
        )}
      >
        {label}{requiredMark}
      </UiCheckboxChoice>
    );
  }

  if (definition.data_type === 'json') {
    return (
      <FormField label={label} required={definition.is_required}>
        <UiTextarea
          size="sm"
          autoDir={false}
          rows={4}
          disabled={fieldDisabled}
          value={toJsonValue(value)}
          placeholder='{"key": "value"}'
          className="font-mono"
          onChange={(e) => onValueChange(definition.id, e.target.value)}
        />
      </FormField>
    );
  }

  return (
    <FormField label={label} required={definition.is_required}>
      <UiInput
        size="sm"
        type={definition.data_type === 'number' ? 'number' : 'text'}
        disabled={fieldDisabled}
        value={toStringValue(value)}
        placeholder={interpolateOperationsTemplate(t('sharedUi.attributes.enter'), { label })}
        onChange={(e) => {
          const next = e.target.value;
          if (definition.data_type === 'number') {
            onValueChange(definition.id, next === '' ? null : Number(next));
            return;
          }
          onValueChange(definition.id, next);
        }}
      />
    </FormField>
  );
};

type AttributeValuesFormProps = {
  items: AttributeValueItem[];
  valuesBySettingsAttributeId: Record<number, unknown>;
  onValueChange: (settingsAttributeId: number, value: unknown) => void;
  disabled?: boolean;
};

export const AttributeValuesForm: React.FC<AttributeValuesFormProps> = ({
  items,
  valuesBySettingsAttributeId,
  onValueChange,
  disabled = false,
}) => {
  const t = useOptionalCultureT();
  const sortedItems = useMemo(
    () => [...items]
      .filter((item) => !isSystemManagedUserAttributeKey(item.settingsAttribute.key))
      .sort((a, b) => {
        const orderDiff = a.settingsAttribute.view_order - b.settingsAttribute.view_order;
        if (orderDiff !== 0) return orderDiff;
        return a.settingsAttribute.key.localeCompare(b.settingsAttribute.key);
      }),
    [items],
  );

  if (sortedItems.length === 0) {
    return (
      <p className="text-xs leading-relaxed text-slate-500 ps-[4px]">
        {t('sharedUi.attributes.none')}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      {sortedItems.map((item) => (
        <AttributeField
          key={item.settingsAttribute.id}
          item={item}
          value={valuesBySettingsAttributeId[item.settingsAttribute.id] ?? item.value ?? null}
          disabled={disabled}
          readOnly={!isAttributeValueItemEditable(item)}
          onValueChange={onValueChange}
        />
      ))}
    </div>
  );
};
