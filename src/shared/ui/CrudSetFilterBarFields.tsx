import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../core/culture/CultureContext';
import {
  CRUD_SET_FILTER_BAR_CONTROL_TYPES,
  CRUD_SET_FILTER_OPTIONS_FROM,
  crudSetFilterOptionsFrom,
  isCrudSetFilterBarControlType,
  isCrudSetFilterOptionsFrom,
  type CrudSetFilterBarFilter,
  type CrudSetFilterBarOption,
  type CrudSetFilterMatchLogic,
} from '../../domain/component-designer/crudSetSpec';
import { AppButton } from './AppButton';
import { FormField } from './FormSection';
import { CrudSetConfigCheckbox } from './CrudSetConfigCheckbox';
import { UiSelect } from './HeroFieldControls';
import { UiInput } from './ai-field-assist/AiAssistInput';
import { cn } from '../../lib/utils';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';
import { TEXT_MUTED_CLASS } from './neutralTones';
import {
  ICON_ACTION_BUTTON_MD_CLASS,
  ICON_ACTION_DELETE_CLASS,
} from './surfaceClasses';

/** Larger hit area on touch screens (ui-responsive, touch targets). */
const TOUCH_TARGET_CLASS = 'shrink-0 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11';

export type CrudSetFilterBarFilterFieldsProps = {
  filter: CrudSetFilterBarFilter;
  onChange: (next: CrudSetFilterBarFilter) => void;
  fieldOptions?: readonly string[];
  fieldClassName?: string;
};

const emptyOption = (): CrudSetFilterBarOption => ({ value: '', label: '' });

/** Per-filter properties for the CRUD Set wizard and Base Components living sample. */
export const CrudSetFilterBarFilterFields: React.FC<CrudSetFilterBarFilterFieldsProps> = ({
  filter,
  onChange,
  fieldOptions,
  fieldClassName,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const filterName = filter.label?.trim() || filter.id;
  const named = (labelKey: string, name: string) => interpolateOperationsTemplate(
    t('crudSet.fields.named'),
    { label: t(labelKey), name },
  );
  const numbered = (key: string, index: number) => interpolateOperationsTemplate(
    t(key),
    { number: (index + 1).toLocaleString(locale), name: filterName },
  );
  const patch = (partial: Partial<CrudSetFilterBarFilter>) => onChange({ ...filter, ...partial });
  const updateOption = (index: number, partial: Partial<CrudSetFilterBarOption>) => {
    patch({
      options: filter.options.map((option, optionIndex) => (
        optionIndex === index ? { ...option, ...partial } : option
      )),
    });
  };

  return (
    <>
      <FormField label={t('crudSet.fields.filter.field')} required className={fieldClassName} reserveHintSlot={false}>
        {fieldOptions && fieldOptions.length > 0 ? (
          <UiSelect
            size="sm"
            value={filter.field}
            onChange={(event) => patch({ field: event.target.value })}
            ariaLabel={named('crudSet.fields.filter.field', filterName)}
          >
            {fieldOptions.map((field) => (
              <option key={field} value={field}>{field}</option>
            ))}
          </UiSelect>
        ) : (
          <UiInput
            size="sm"
            autoDir={false}
            value={filter.field}
            onChange={(event) => patch({ field: event.target.value })}
            ariaLabel={named('crudSet.fields.filter.field', filterName)}
          />
        )}
      </FormField>
      <FormField label={t('crudSet.fields.filter.label')} required className={fieldClassName} reserveHintSlot={false}>
        <UiInput
          size="sm"
          autoDir={false}
          value={filter.label}
          onChange={(event) => patch({ label: event.target.value })}
          ariaLabel={named('crudSet.fields.filter.label', filterName)}
        />
      </FormField>
      <FormField label={t('crudSet.fields.filter.control')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          value={filter.controlType}
          onChange={(event) => {
            const controlType = isCrudSetFilterBarControlType(event.target.value)
              ? event.target.value
              : 'select';
            patch({ controlType });
          }}
          ariaLabel={named('crudSet.fields.filter.control', filterName)}
        >
          {CRUD_SET_FILTER_BAR_CONTROL_TYPES.map((type) => (
            <option key={type} value={type}>{t(`crudSet.fields.option.filterBarControlType.${type}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField
        label={t('crudSet.fields.filter.optionsFrom')}
        hint={t('crudSet.fields.filter.optionsFromHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiSelect
          size="sm"
          value={crudSetFilterOptionsFrom(filter)}
          onChange={(event) => patch({
            optionsFrom: isCrudSetFilterOptionsFrom(event.target.value) ? event.target.value : 'static',
          })}
          ariaLabel={named('crudSet.fields.filter.optionsFrom', filterName)}
        >
          {CRUD_SET_FILTER_OPTIONS_FROM.map((source) => (
            <option key={source} value={source}>{t(`crudSet.fields.option.filterOptionsFrom.${source}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      {filter.controlType === 'checkbox-group' ? (
        <FormField label={t('crudSet.fields.filter.matchLogic')} className={fieldClassName} reserveHintSlot={false}>
          <UiSelect
            size="sm"
            value={filter.matchLogic === 'and' ? 'and' : 'or'}
            onChange={(event) => {
              const matchLogic: CrudSetFilterMatchLogic = event.target.value === 'and' ? 'and' : 'or';
              patch({ matchLogic });
            }}
            ariaLabel={named('crudSet.fields.filter.matchLogic', filterName)}
          >
            <option value="or">{t('crudSet.fields.option.matchLogic.or')}</option>
            <option value="and">{t('crudSet.fields.option.matchLogic.and')}</option>
          </UiSelect>
        </FormField>
      ) : null}
      {filter.controlType === 'select' ? (
        <CrudSetConfigCheckbox
          label={t('crudSet.fields.filter.multiple')}
          checked={filter.multiple === true}
          fieldClassName={fieldClassName}
          onChange={(checked) => patch({ multiple: checked })}
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <p className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>{t('crudSet.fields.filter.options')}</p>
        {filter.options.length > 0 ? (
          <div className={cn('flex items-center gap-2 text-xs', TEXT_MUTED_CLASS)} aria-hidden>
            <span className="min-w-0 flex-1">{t('crudSet.fields.filter.optionValueHeading')}</span>
            <span className="min-w-0 flex-1">{t('crudSet.fields.filter.optionLabelHeading')}</span>
            <span className="w-7 shrink-0" />
          </div>
        ) : null}
        {filter.options.map((option, index) => (
          <div key={`${filter.id}-option-${index}`} className="flex items-center gap-2">
            <UiInput
              size="sm"
              autoDir={false}
              value={option.value}
              onChange={(event) => updateOption(index, { value: event.target.value })}
              ariaLabel={numbered('crudSet.fields.filter.optionValue', index)}
            />
            <UiInput
              size="sm"
              autoDir={false}
              value={option.label}
              onChange={(event) => updateOption(index, { label: event.target.value })}
              ariaLabel={numbered('crudSet.fields.filter.optionLabel', index)}
            />
            <AppButton
              type="button"
              className={cn(ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS, TOUCH_TARGET_CLASS)}
              aria-label={numbered('crudSet.fields.filter.removeOption', index)}
              onClick={() => patch({
                options: filter.options.filter((_, optionIndex) => optionIndex !== index),
              })}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </AppButton>
          </div>
        ))}
        <AppButton
          size="sm"
          intent="secondary"
          className="self-start"
          onClick={() => patch({ options: [...filter.options, emptyOption()] })}
        >
          <Plus className="h-3.5 w-3.5" />
          {t('crudSet.fields.filter.addOption')}
        </AppButton>
      </div>
    </>
  );
};
