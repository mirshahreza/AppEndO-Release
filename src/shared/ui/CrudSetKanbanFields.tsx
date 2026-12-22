import React from 'react';
import { useOptionalCulture, useOptionalCultureT } from '../../core/culture/CultureContext';
import {
  CRUD_SET_KANBAN_COLUMN_LAYOUTS,
  CRUD_SET_KANBAN_COLUMN_WIDTHS,
  CRUD_SET_KANBAN_DENSITIES,
  CRUD_SET_KANBAN_HEIGHTS,
  CRUD_SET_KANBAN_TONES,
  crudSetKanbanColoredColumns,
  crudSetKanbanColumnLayout,
  crudSetKanbanColumnWidth,
  crudSetKanbanDensity,
  crudSetKanbanDescriptionField,
  crudSetKanbanEnableKeyboardMove,
  crudSetKanbanHeight,
  crudSetKanbanHideEmptyColumns,
  crudSetKanbanInteractive,
  crudSetKanbanShowCardCount,
  crudSetKanbanShowDescriptions,
  crudSetKanbanStatusField,
  crudSetKanbanTitleField,
  crudSetKanbanTone,
  crudSetKanbanWipLimit,
  isCrudSetKanbanColumnLayout,
  isCrudSetKanbanColumnWidth,
  isCrudSetKanbanDensity,
  isCrudSetKanbanHeight,
  isCrudSetKanbanTone,
  type CrudSetKanbanConfig,
  type CrudSetKanbanStatusColumn,
  type CrudSetSpec,
} from '../../domain/component-designer/crudSetSpec';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';
import { FormField } from './FormSection';
import { AppButton } from './AppButton';
import { CrudSetConfigCheckbox } from './CrudSetConfigCheckbox';
import { UiSelect } from './HeroFieldControls';
import { UiInput } from './ai-field-assist/AiAssistInput';

export type CrudSetKanbanFieldsProps = {
  kanban: CrudSetKanbanConfig;
  columns: CrudSetSpec['columns'];
  fieldOptions?: readonly string[];
  onChange: (next: CrudSetKanbanConfig) => void;
  fieldClassName?: string;
  selectClassName?: string;
};

/** UiKanbanBoard chrome for the CRUD Set wizard and living sample. */
export const CrudSetKanbanFields: React.FC<CrudSetKanbanFieldsProps> = ({
  kanban,
  columns,
  fieldOptions,
  onChange,
  fieldClassName,
  selectClassName,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const numbered = (key: string, index: number) => interpolateOperationsTemplate(
    t(key),
    { number: (index + 1).toLocaleString(locale) },
  );
  const spec = { kanban, columns };
  const options = fieldOptions?.length
    ? [...fieldOptions]
    : columns.map((column) => column.field).filter(Boolean);
  const patch = (partial: Partial<CrudSetKanbanConfig>) => onChange({ ...kanban, ...partial });
  const coloredColumns = crudSetKanbanColoredColumns(spec);
  const interactive = crudSetKanbanInteractive(spec);

  return (
    <>
      <FormField label={t('crudSet.fields.kanban.statusField')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetKanbanStatusField(spec)}
          onChange={(event) => patch({ statusField: event.target.value })}
          ariaLabel={t('crudSet.fields.kanban.statusField')}
        >
          {options.map((field) => (
            <option key={field} value={field}>{field}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField
        label={t('crudSet.fields.kanban.statusColumns')}
        hint={t('crudSet.fields.kanban.statusColumnsHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <div className="flex flex-col gap-2">
          {(kanban.statusColumns ?? []).map((column, index) => (
            <div key={`${column.value}-${index}`} className="flex items-center gap-2">
              <UiInput
                size="sm"
                autoDir={false}
                className="min-w-0 flex-1"
                value={column.value}
                onChange={(event) => {
                  const next = [...(kanban.statusColumns ?? [])];
                  next[index] = { ...column, value: event.target.value };
                  patch({ statusColumns: next });
                }}
                ariaLabel={numbered('crudSet.fields.kanban.columnValueNamed', index)}
                placeholder={t('crudSet.fields.kanban.columnValue')}
              />
              <UiInput
                size="sm"
                autoDir={false}
                className="min-w-0 flex-1"
                value={column.label ?? ''}
                onChange={(event) => {
                  const next = [...(kanban.statusColumns ?? [])];
                  next[index] = { ...column, label: event.target.value };
                  patch({ statusColumns: next });
                }}
                ariaLabel={numbered('crudSet.fields.kanban.columnLabelNamed', index)}
                placeholder={t('crudSet.fields.kanban.columnLabel')}
              />
              <AppButton
                type="button"
                size="xs"
                intent="ghost"
                aria-label={numbered('crudSet.fields.kanban.removeColumnNamed', index)}
                onClick={() => {
                  const next = (kanban.statusColumns ?? []).filter((_, itemIndex) => itemIndex !== index);
                  patch({ statusColumns: next });
                }}
              >
                {t('crudSet.fields.kanban.removeColumn')}
              </AppButton>
            </div>
          ))}
          <AppButton
            type="button"
            size="xs"
            intent="secondary"
            onClick={() => {
              const next: CrudSetKanbanStatusColumn[] = [
                ...(kanban.statusColumns ?? []),
                { value: '', label: '' },
              ];
              patch({ statusColumns: next });
            }}
          >
            {t('crudSet.columns.add')}
          </AppButton>
        </div>
      </FormField>
      <FormField label={t('crudSet.fields.kanban.cardTitleField')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetKanbanTitleField(spec)}
          onChange={(event) => patch({ titleField: event.target.value })}
          ariaLabel={t('crudSet.fields.kanban.cardTitleField')}
        >
          {options.map((field) => (
            <option key={field} value={field}>{field}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.kanban.cardDescriptionField')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetKanbanDescriptionField(spec)}
          onChange={(event) => patch({ descriptionField: event.target.value })}
          ariaLabel={t('crudSet.fields.kanban.cardDescriptionField')}
        >
          {options.map((field) => (
            <option key={field} value={field}>{field}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.kanban.height')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetKanbanHeight(spec)}
          onChange={(event) => {
            if (isCrudSetKanbanHeight(event.target.value)) {
              patch({ height: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.kanban.height')}
        >
          {CRUD_SET_KANBAN_HEIGHTS.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.kanbanHeight.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.kanban.columnWidth')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetKanbanColumnWidth(spec)}
          onChange={(event) => {
            if (isCrudSetKanbanColumnWidth(event.target.value)) {
              patch({ columnWidth: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.kanban.columnWidth')}
        >
          {CRUD_SET_KANBAN_COLUMN_WIDTHS.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.kanbanColumnWidth.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.kanban.columnLayout')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetKanbanColumnLayout(spec)}
          onChange={(event) => {
            if (isCrudSetKanbanColumnLayout(event.target.value)) {
              patch({ columnLayout: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.kanban.columnLayout')}
        >
          {CRUD_SET_KANBAN_COLUMN_LAYOUTS.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.kanbanColumnLayout.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.kanban.density')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetKanbanDensity(spec)}
          onChange={(event) => {
            if (isCrudSetKanbanDensity(event.target.value)) {
              patch({ density: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.kanban.density')}
        >
          {CRUD_SET_KANBAN_DENSITIES.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.kanbanDensity.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.kanban.cardCount')}
        checked={crudSetKanbanShowCardCount(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ showCardCount: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.kanban.descriptions')}
        checked={crudSetKanbanShowDescriptions(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ showDescriptions: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.kanban.coloredColumns')}
        checked={coloredColumns}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ coloredColumns: checked })}
      />
      {!coloredColumns ? (
        <FormField label={t('crudSet.fields.kanban.columnTone')} className={fieldClassName} reserveHintSlot={false}>
          <UiSelect
            size="sm"
            className={selectClassName}
            value={crudSetKanbanTone(spec)}
            onChange={(event) => {
              if (isCrudSetKanbanTone(event.target.value)) {
                patch({ tone: event.target.value });
              }
            }}
            ariaLabel={t('crudSet.fields.kanban.columnTone')}
          >
            {CRUD_SET_KANBAN_TONES.map((item) => (
              <option key={item} value={item}>{t(`crudSet.fields.option.kanbanTone.${item}`)}</option>
            ))}
          </UiSelect>
        </FormField>
      ) : null}
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.kanban.hideEmpty')}
        checked={crudSetKanbanHideEmptyColumns(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ hideEmptyColumns: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.kanban.dragCards')}
        checked={interactive}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ interactive: checked })}
      />
      {interactive ? (
        <CrudSetConfigCheckbox
          label={t('crudSet.fields.kanban.keyboardMove')}
          checked={crudSetKanbanEnableKeyboardMove(spec)}
          fieldClassName={fieldClassName}
          selectClassName={selectClassName}
          onChange={(checked) => patch({ enableKeyboardMove: checked })}
        />
      ) : null}
      <FormField label={t('crudSet.fields.kanban.wipLimitPerColumn')} className={fieldClassName} reserveHintSlot={false}>
        <UiInput
          size="sm"
          autoDir={false}
          value={String(crudSetKanbanWipLimit(spec))}
          onChange={(event) => {
            const parsed = Number(event.target.value);
            patch({ wipLimit: Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0 });
          }}
          ariaLabel={t('crudSet.fields.kanban.wipLimitPerColumn')}
        />
      </FormField>
    </>
  );
};
