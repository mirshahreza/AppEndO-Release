import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../core/culture/CultureContext';
import {
  crudSetColumnAfterCellKindChange,
  crudSetColumnAfterTransformChange,
  crudSetAllowedCellKindsForColumn,
  crudSetAllowedTransformsForColumn,
  crudSetCoerceColumnDisplay,
  crudSetTransformFormatPlaceholder,
  crudSetTransformFormatValue,
  crudSetTransformUsesFormat,
  type CrudSetFieldMeta,
} from '../../domain/component-designer/crudSetColumnDisplayPolicy';
import {
  CRUD_SET_COLUMN_CARD_ROLES,
  CRUD_SET_COLUMN_HIDE_BELOW,
  CRUD_SET_COLUMN_PINS,
  CRUD_SET_CONDITIONAL_BACKGROUND_PRESETS,
  CRUD_SET_CONDITIONAL_DEFAULT_BACKGROUND,
  CRUD_SET_CONDITIONAL_WHENS,
  CRUD_SET_FORM_PLACEMENTS,
  CRUD_SET_FORM_CONTROLS,
  CRUD_SET_IMAGE_MASKS,
  CRUD_SET_STACK_LAYOUTS,
  crudSetColumnCardRole,
  crudSetColumnCellKind,
  crudSetColumnConditionalRules,
  crudSetColumnFilterable,
  crudSetColumnFormPlacement,
  crudSetColumnHideBelow,
  crudSetColumnImageMask,
  crudSetColumnIsRowHeader,
  crudSetColumnLabel,
  crudSetColumnPinned,
  crudSetColumnSecondaryField,
  crudSetColumnSortable,
  crudSetColumnStack,
  crudSetColumnTransform,
  crudSetHumanizeField,
  crudSetNormalizeConditionalBackground,
  isCrudSetColumnCardRole,
  isCrudSetColumnHideBelow,
  isCrudSetColumnPin,
  isCrudSetConditionalWhen,
  isCrudSetFormControl,
  isCrudSetFormPlacement,
  isCrudSetImageMask,
  isCrudSetStackLayout,
  type CrudSetConditionalRule,
  type CrudSetGridColumn,
} from '../../domain/component-designer/crudSetSpec';
import { AppButton } from './AppButton';
import { FormField } from './FormSection';
import { CrudSetConfigCheckbox } from './CrudSetConfigCheckbox';
import { UiSelect } from './HeroFieldControls';
import { UiColorPicker } from './UiColorPicker';
import { UiInput } from './ai-field-assist/AiAssistInput';
import { cn } from '../../lib/utils';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';
import { BORDER_DEFAULT_CLASS, TEXT_MUTED_CLASS } from './neutralTones';
import {
  ICON_ACTION_BUTTON_MD_CLASS,
  ICON_ACTION_DELETE_CLASS,
} from './surfaceClasses';

/** Larger hit area on touch screens (ui-responsive, touch targets). */
const TOUCH_TARGET_CLASS = 'shrink-0 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11';

/** Select key for "unset": UiSelect shows a blank box for an empty value. Never stored. */
const UNSET_OPTION = '__unset__';
const toSelectValue = (value: string): string => value || UNSET_OPTION;
const fromSelectValue = (value: string): string => (value === UNSET_OPTION ? '' : value);

export type CrudSetColumnPropertyFieldsProps = {
  column: CrudSetGridColumn;
  columns?: readonly CrudSetGridColumn[];
  onChange: (next: CrudSetGridColumn) => void;
  fieldOptions?: readonly string[];
  fieldMeta?: CrudSetFieldMeta;
  resolveFieldMeta?: (fieldName: string) => CrudSetFieldMeta | undefined;
  fieldClassName?: string;
  columnIndex?: number;
  enableColumnLayout?: boolean;
};

const widthInputValue = (column: CrudSetGridColumn): string => (
  column.width == null ? '' : String(column.width)
);

const parseWidthInput = (raw: string): CrudSetGridColumn['width'] => {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : trimmed;
};

const fieldNeedsCompareValue = (when: CrudSetConditionalRule['when']): boolean => (
  when === 'equals' || when === 'not-equals' || when === 'contains'
);

const emptyRule = (): CrudSetConditionalRule => ({
  when: 'equals',
  value: '',
  background: CRUD_SET_CONDITIONAL_DEFAULT_BACKGROUND,
});

const DatasetFieldControl: React.FC<{
  value: string;
  options?: readonly string[];
  ariaLabel: string;
  onChange: (next: string) => void;
  allowEmpty?: boolean;
}> = ({ value, options, ariaLabel, onChange, allowEmpty = false }) => {
  const t = useOptionalCultureT();
  if (options && options.length > 0) {
    const merged = options.includes(value) || !value
      ? options
      : [value, ...options];
    return (
      <UiSelect
        size="sm"
        value={allowEmpty ? toSelectValue(value) : value}
        onChange={(event) => onChange(fromSelectValue(event.target.value))}
        ariaLabel={ariaLabel}
      >
        {allowEmpty ? <option value={UNSET_OPTION}>{t('crudSet.fields.none')}</option> : null}
        {merged.map((field) => (
          <option key={field} value={field}>{field}</option>
        ))}
      </UiSelect>
    );
  }
  return (
    <UiInput
      size="sm"
      autoDir={false}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      ariaLabel={ariaLabel}
    />
  );
};

/** Per-column properties for the CRUD Set wizard and Base Components living sample. */
export const CrudSetColumnPropertyFields: React.FC<CrudSetColumnPropertyFieldsProps> = ({
  column,
  columns,
  onChange,
  fieldOptions,
  fieldMeta,
  resolveFieldMeta,
  fieldClassName,
  columnIndex = 0,
  enableColumnLayout = false,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const patch = (partial: Partial<CrudSetGridColumn>) => onChange({ ...column, ...partial });
  const field = column.field;
  const named = (labelKey: string, name: string) => interpolateOperationsTemplate(
    t('crudSet.fields.named'),
    { label: t(labelKey), name },
  );
  const numbered = (key: string, index: number) => interpolateOperationsTemplate(
    t(key),
    { number: (index + 1).toLocaleString(locale), name: field },
  );
  const cellKind = crudSetColumnCellKind(column);
  const transform = crudSetColumnTransform(column);
  const secondaryField = crudSetColumnSecondaryField(column);
  const rules = crudSetColumnConditionalRules(column);
  const secondaryOptions = fieldOptions?.filter((name) => name !== field);
  const meta = fieldMeta ?? resolveFieldMeta?.(field);
  const displayKinds = crudSetAllowedCellKindsForColumn(column, meta);
  const transformOptions = crudSetAllowedTransformsForColumn(column, meta);
  const cardRoleColumns = columns ?? [column];

  return (
    <>
      <FormField
        label={t('crudSet.fields.column.datasetField')}
        hint={t('crudSet.fields.column.datasetFieldHint')}
        required
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <DatasetFieldControl
          value={field}
          options={fieldOptions}
          ariaLabel={named('crudSet.fields.column.datasetField', crudSetColumnLabel(column))}
          onChange={(nextField) => {
            const nextLabel = column.label === crudSetHumanizeField(field)
              ? crudSetHumanizeField(nextField)
              : column.label;
            const nextMeta = resolveFieldMeta?.(nextField);
            onChange(crudSetCoerceColumnDisplay({
              ...column,
              field: nextField,
              label: nextLabel,
              secondaryField: column.secondaryField === nextField ? undefined : column.secondaryField,
            }, nextMeta));
          }}
        />
      </FormField>
      <FormField label={t('crudSet.fields.column.label')} required className={fieldClassName} reserveHintSlot={false}>
        <UiInput
          size="sm"
          autoDir={false}
          value={column.label ?? crudSetColumnLabel(column)}
          onChange={(event) => patch({ label: event.target.value })}
          ariaLabel={named('crudSet.fields.column.label', field)}
        />
      </FormField>
      <FormField
        label={t('crudSet.fields.column.formPlacement')}
        hint={t('crudSet.fields.column.formPlacementHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiSelect
          size="sm"
          value={crudSetColumnFormPlacement(column)}
          onChange={(event) => patch({
            formPlacement: isCrudSetFormPlacement(event.target.value) ? event.target.value : 'main',
          })}
          ariaLabel={named('crudSet.fields.column.formPlacement', field)}
        >
          {CRUD_SET_FORM_PLACEMENTS.map((placement) => (
            <option key={placement} value={placement}>{t(`crudSet.fields.option.formPlacement.${placement}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField
        label={t('crudSet.fields.column.formControl')}
        hint={t('crudSet.fields.column.formControlHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiSelect
          size="sm"
          value={column.formControl && isCrudSetFormControl(column.formControl) ? column.formControl : 'auto'}
          onChange={(event) => patch({
            formControl: isCrudSetFormControl(event.target.value) ? event.target.value : 'auto',
          })}
          ariaLabel={named('crudSet.fields.column.formControl', field)}
        >
          {CRUD_SET_FORM_CONTROLS.map((control) => (
            <option key={control} value={control}>{t(`crudSet.fields.option.formControl.${control}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField
        label={t('crudSet.fields.column.visibleWhenField')}
        hint={t('crudSet.fields.column.visibleWhenFieldHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <DatasetFieldControl
          value={column.visibleWhen?.field ?? ''}
          options={fieldOptions}
          allowEmpty
          ariaLabel={named('crudSet.fields.column.visibleWhenField', field)}
          onChange={(next) => patch({
            visibleWhen: next
              ? { field: next, equals: column.visibleWhen?.equals ?? '' }
              : undefined,
          })}
        />
      </FormField>
      {column.visibleWhen?.field ? (
        <FormField label={t('crudSet.fields.column.visibleWhenEquals')} className={fieldClassName} reserveHintSlot={false}>
          <UiInput
            size="sm"
            autoDir={false}
            value={column.visibleWhen.equals}
            onChange={(event) => patch({
              visibleWhen: { field: column.visibleWhen!.field, equals: event.target.value },
            })}
            ariaLabel={named('crudSet.fields.column.visibleWhenEquals', field)}
          />
        </FormField>
      ) : null}
      <FormField
        label={t('crudSet.fields.column.secondaryField')}
        hint={t('crudSet.fields.column.secondaryFieldHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <DatasetFieldControl
          value={secondaryField}
          options={secondaryOptions ?? fieldOptions}
          allowEmpty
          ariaLabel={named('crudSet.fields.column.secondaryField', field)}
          onChange={(next) => patch({
            secondaryField: next || undefined,
            stack: next ? (column.stack === 'inline' ? 'inline' : 'stacked') : 'none',
          })}
        />
      </FormField>
      {secondaryField ? (
        <FormField label={t('crudSet.fields.column.stack')} className={fieldClassName} reserveHintSlot={false}>
          <UiSelect
            size="sm"
            value={crudSetColumnStack(column)}
            onChange={(event) => patch({
              stack: isCrudSetStackLayout(event.target.value) ? event.target.value : 'stacked',
            })}
            ariaLabel={named('crudSet.fields.column.stack', field)}
          >
            {CRUD_SET_STACK_LAYOUTS.filter((layout) => layout !== 'none').map((layout) => (
              <option key={layout} value={layout}>{t(`crudSet.fields.option.stackLayout.${layout}`)}</option>
            ))}
          </UiSelect>
        </FormField>
      ) : null}
      <FormField
        label={t('crudSet.fields.column.display')}
        hint={t('crudSet.fields.column.displayHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiSelect
          size="sm"
          value={cellKind}
          onChange={(event) => onChange(crudSetColumnAfterCellKindChange(column, event.target.value, meta))}
          ariaLabel={named('crudSet.fields.column.display', field)}
        >
          {displayKinds.map((kind) => (
            <option key={kind} value={kind}>{t(`crudSet.fields.option.cellKind.${kind}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      {cellKind === 'image' ? (
        <FormField label={t('crudSet.fields.column.imageMask')} className={fieldClassName} reserveHintSlot={false}>
          <UiSelect
            size="sm"
            value={crudSetColumnImageMask(column)}
            onChange={(event) => patch({
              imageMask: isCrudSetImageMask(event.target.value) ? event.target.value : 'none',
            })}
            ariaLabel={named('crudSet.fields.column.imageMask', field)}
          >
            {CRUD_SET_IMAGE_MASKS.map((mask) => (
              <option key={mask} value={mask}>{t(`crudSet.fields.option.imageMask.${mask}`)}</option>
            ))}
          </UiSelect>
        </FormField>
      ) : null}
      <FormField
        label={t('crudSet.fields.column.transform')}
        hint={t('crudSet.fields.column.transformHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiSelect
          size="sm"
          value={transform}
          onChange={(event) => onChange(crudSetColumnAfterTransformChange(column, event.target.value, meta))}
          ariaLabel={named('crudSet.fields.column.transform', field)}
        >
          {transformOptions.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.columnTransform.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      {crudSetTransformUsesFormat(transform) ? (
        <FormField
          label={t(`crudSet.fields.column.format.${transform}`)}
          hint={t(`crudSet.fields.column.format.${transform}.hint`)}
          className={fieldClassName}
          reserveHintSlot={false}
        >
          <UiInput
            size="sm"
            autoDir={false}
            value={crudSetTransformFormatValue(column)}
            placeholder={transform === 'link-custom-label'
              ? t('crudSet.fields.column.format.link-custom-label.placeholder')
              : crudSetTransformFormatPlaceholder(transform)}
            onChange={(event) => patch({ transformFormat: event.target.value })}
            ariaLabel={named(`crudSet.fields.column.format.${transform}`, field)}
          />
        </FormField>
      ) : null}
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.column.sortable')}
        checked={crudSetColumnSortable(column)}
        fieldClassName={fieldClassName}
        onChange={(checked) => patch({ sortable: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.column.filterable')}
        checked={crudSetColumnFilterable(column)}
        fieldClassName={fieldClassName}
        onChange={(checked) => patch({ filterable: checked })}
      />
      <FormField
        label={t('crudSet.fields.column.width')}
        hint={t('crudSet.fields.column.widthHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiInput
          size="sm"
          autoDir={false}
          value={widthInputValue(column)}
          onChange={(event) => patch({ width: parseWidthInput(event.target.value) })}
          ariaLabel={named('crudSet.fields.column.width', field)}
        />
      </FormField>
      <FormField label={t('crudSet.fields.column.cardRole')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          value={crudSetColumnCardRole(column, cardRoleColumns, columnIndex)}
          onChange={(event) => {
            if (isCrudSetColumnCardRole(event.target.value)) {
              patch({ cardRole: event.target.value });
            }
          }}
          ariaLabel={named('crudSet.fields.column.cardRole', field)}
        >
          {CRUD_SET_COLUMN_CARD_ROLES.map((role) => (
            <option key={role} value={role}>{t(`crudSet.fields.option.columnCardRole.${role}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      {cellKind !== 'image' ? (
        <FormField label={t('crudSet.fields.column.cardLabel')} className={fieldClassName} reserveHintSlot={false}>
          <UiInput
            size="sm"
            autoDir={false}
            value={column.cardLabel ?? ''}
            onChange={(event) => patch({ cardLabel: event.target.value || undefined })}
            ariaLabel={named('crudSet.fields.column.cardLabel', field)}
          />
        </FormField>
      ) : null}
      <FormField label={t('crudSet.fields.column.hideBelow')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          value={toSelectValue(crudSetColumnHideBelow(column) ?? '')}
          onChange={(event) => {
            const next = fromSelectValue(event.target.value);
            patch({ hideBelow: isCrudSetColumnHideBelow(next) ? next : undefined });
          }}
          ariaLabel={named('crudSet.fields.column.hideBelow', field)}
        >
          <option value={UNSET_OPTION}>{t('crudSet.fields.column.alwaysVisible')}</option>
          {CRUD_SET_COLUMN_HIDE_BELOW.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.columnHideBelow.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.column.rowHeader')}
        checked={crudSetColumnIsRowHeader(column, columnIndex)}
        fieldClassName={fieldClassName}
        onChange={(checked) => patch({ isRowHeader: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.column.resizable')}
        checked={column.resizable !== false}
        fieldClassName={fieldClassName}
        onChange={(checked) => patch({ resizable: checked })}
      />
      {enableColumnLayout ? (
        <>
          <CrudSetConfigCheckbox
            label={t('crudSet.fields.column.hideable')}
            checked={column.hideable !== false}
            fieldClassName={fieldClassName}
            onChange={(checked) => patch({ hideable: checked })}
          />
          <CrudSetConfigCheckbox
            label={t('crudSet.fields.column.reorderable')}
            checked={column.reorderable !== false}
            fieldClassName={fieldClassName}
            onChange={(checked) => patch({ reorderable: checked })}
          />
          <FormField label={t('crudSet.fields.column.pin')} className={fieldClassName} reserveHintSlot={false}>
            <UiSelect
              size="sm"
              value={crudSetColumnPinned(column)}
              onChange={(event) => {
                if (isCrudSetColumnPin(event.target.value)) {
                  patch({ pinned: event.target.value });
                }
              }}
              ariaLabel={named('crudSet.fields.column.pin', field)}
            >
              {CRUD_SET_COLUMN_PINS.map((item) => (
                <option key={item} value={item}>{t(`crudSet.fields.option.columnPin.${item}`)}</option>
              ))}
            </UiSelect>
          </FormField>
        </>
      ) : null}
      <FormField
        label={t('crudSet.fields.column.conditionalFormat')}
        hint={t('crudSet.fields.column.conditionalFormatHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <div className="flex flex-col gap-2">
          {rules.map((rule, index) => (
            <div key={`${rule.when}-${index}`} className={cn('flex flex-col gap-1 rounded-md border p-2', BORDER_DEFAULT_CLASS)}>
              <div className="flex items-center justify-between gap-2">
                <span className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>
                  {numbered('crudSet.fields.column.rule', index)}
                </span>
                <AppButton
                  type="button"
                  className={cn(ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS, TOUCH_TARGET_CLASS)}
                  aria-label={numbered('crudSet.fields.column.removeRule', index)}
                  onClick={() => patch({
                    conditionalFormat: rules.filter((_, ruleIndex) => ruleIndex !== index),
                  })}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </AppButton>
              </div>
              <UiSelect
                size="sm"
                value={rule.when}
                onChange={(event) => {
                  const when = isCrudSetConditionalWhen(event.target.value)
                    ? event.target.value
                    : 'equals';
                  patch({
                    conditionalFormat: rules.map((item, ruleIndex) => (
                      ruleIndex === index ? { ...item, when } : item
                    )),
                  });
                }}
                ariaLabel={numbered('crudSet.fields.column.ruleCondition', index)}
              >
                {CRUD_SET_CONDITIONAL_WHENS.map((when) => (
                  <option key={when} value={when}>{t(`crudSet.fields.option.conditionalWhen.${when}`)}</option>
                ))}
              </UiSelect>
              {fieldNeedsCompareValue(rule.when) ? (
                <UiInput
                  size="sm"
                  autoDir={false}
                  value={rule.value ?? ''}
                  onChange={(event) => patch({
                    conditionalFormat: rules.map((item, ruleIndex) => (
                      ruleIndex === index ? { ...item, value: event.target.value } : item
                    )),
                  })}
                  ariaLabel={numbered('crudSet.fields.column.ruleValue', index)}
                />
              ) : null}
              <FormField label={t('crudSet.fields.column.background')} className={fieldClassName} reserveHintSlot={false}>
                <UiColorPicker
                  size="sm"
                  variant="popover"
                  format="hex"
                  showPresets
                  presets={CRUD_SET_CONDITIONAL_BACKGROUND_PRESETS}
                  value={crudSetNormalizeConditionalBackground(rule.background)
                    ?? CRUD_SET_CONDITIONAL_DEFAULT_BACKGROUND}
                  onChange={(next) => {
                    const background = crudSetNormalizeConditionalBackground(next)
                      ?? CRUD_SET_CONDITIONAL_DEFAULT_BACKGROUND;
                    patch({
                      conditionalFormat: rules.map((item, ruleIndex) => (
                        ruleIndex === index ? { ...item, background } : item
                      )),
                    });
                  }}
                  ariaLabel={numbered('crudSet.fields.column.ruleBackground', index)}
                />
              </FormField>
            </div>
          ))}
          <AppButton
            size="sm"
            intent="utility"
            aria-label={named('crudSet.fields.column.addRule', field)}
            onClick={() => patch({ conditionalFormat: [...rules, emptyRule()] })}
          >
            <Plus className="h-3.5 w-3.5" />
            {t('crudSet.fields.column.addRule')}
          </AppButton>
        </div>
      </FormField>
    </>
  );
};
