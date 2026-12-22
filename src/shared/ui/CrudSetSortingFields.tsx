import React from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import {
  CRUD_SET_SORT_DIRECTIONS,
  crudSetColumnLabel,
  crudSetColumnSortable,
  crudSetSortingDefaultDirection,
  crudSetSortingDefaultField,
  isCrudSetSortDirection,
  type CrudSetGridColumn,
  type CrudSetSortingConfig,
} from '../../domain/component-designer/crudSetSpec';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';
import { FormField } from './FormSection';
import { UiSelect } from './HeroFieldControls';
import { TEXT_MUTED_CLASS } from './neutralTones';
import { cn } from '../../lib/utils';

export type CrudSetSortingFieldsProps = {
  sorting: CrudSetSortingConfig;
  columns: readonly CrudSetGridColumn[];
  showFooter?: boolean;
  onChange: (next: CrudSetSortingConfig) => void;
  fieldClassName?: string;
  selectClassName?: string;
};

/** Sort defaults for the CRUD Set wizard and living sample. Footer sort toggle lives in paging fields. */
export const CrudSetSortingFields: React.FC<CrudSetSortingFieldsProps> = ({
  sorting,
  columns,
  showFooter = true,
  onChange,
  fieldClassName,
  selectClassName,
}) => {
  const t = useOptionalCultureT();
  const spec = { columns: [...columns], sorting };
  const defaultField = crudSetSortingDefaultField(spec);
  const defaultDirection = crudSetSortingDefaultDirection(spec);
  const patch = (partial: Partial<CrudSetSortingConfig>) => onChange({ ...sorting, ...partial });
  const fieldOptions = columns.filter((column) => column.field.trim());

  return (
    <>
      {!showFooter ? (
        <p className={cn('text-sm', TEXT_MUTED_CLASS)}>
          {t('crudSet.fields.sorting.footerNote')}
        </p>
      ) : null}
      <FormField label={t('crudSet.fields.sorting.defaultSortField')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={defaultField}
          onChange={(event) => patch({ defaultField: event.target.value })}
          ariaLabel={t('crudSet.fields.sorting.defaultSortField')}
        >
          {fieldOptions.map((column) => (
            <option key={column.field} value={column.field}>
              {crudSetColumnSortable(column)
                ? crudSetColumnLabel(column)
                : interpolateOperationsTemplate(
                  t('crudSet.fields.sorting.headerSortOff'),
                  { name: crudSetColumnLabel(column) },
                )}
            </option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.sorting.defaultDirection')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={defaultDirection}
          onChange={(event) => {
            const next = event.target.value;
            if (isCrudSetSortDirection(next)) {
              patch({ defaultDirection: next });
            }
          }}
          ariaLabel={t('crudSet.fields.sorting.defaultDirection')}
        >
          {CRUD_SET_SORT_DIRECTIONS.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.sortDirection.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
    </>
  );
};
