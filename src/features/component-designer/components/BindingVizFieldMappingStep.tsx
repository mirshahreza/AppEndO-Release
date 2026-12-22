import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  DesignerVizFieldMapping,
  DesignerVizSheetFieldMapping,
  VizWidgetKind,
} from '../../../domain/component-designer/visualizationDataTransform';
import type { DesignerBindingDefinitions, DesignerDocument } from '../../../domain/component-designer/types';
import { AppButton } from '../../../shared/ui/AppButton';
import { FormField, FormSection, UiInput, UiSelect } from '../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { BindingDataFlowHint } from './BindingDataFlowHint';
import { InspectorDynamicActionsField } from './InspectorDynamicActionsField';
import { useWizardText } from './bindingWizardParts';

type BindingVizFieldMappingStepProps = {
  widgetKind: VizWidgetKind;
  availableFields: string[];
  mapping: DesignerVizFieldMapping;
  onChange: (mapping: DesignerVizFieldMapping) => void;
  document?: DesignerDocument;
  bindingDefinitions?: DesignerBindingDefinitions;
};

const FieldSelect: React.FC<{
  label: string;
  hint?: string;
  value: string;
  fields: string[];
  allowEmpty?: boolean;
  onChange: (value: string) => void;
}> = ({ label, hint, value, fields, allowEmpty, onChange }) => {
  const { t } = useWizardText();
  return (
    <FormField label={label} hint={hint}>
      <UiSelect size="sm" ariaLabel={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {(allowEmpty ? ['', ...fields] : (fields.length > 0 ? fields : [value])).map((field) => (
          <option key={field || '__empty__'} value={field}>{field || t('designer.binding.wizard.none')}</option>
        ))}
      </UiSelect>
    </FormField>
  );
};

const humanizeField = (field: string): string =>
  field.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const BindingVizFieldMappingStep: React.FC<BindingVizFieldMappingStepProps> = ({
  availableFields,
  mapping,
  onChange,
  document,
  bindingDefinitions,
}) => {
  const { t, text } = useWizardText();
  if (mapping.kind === 'tree') {
    return (
      <div className="space-y-3">
        <BindingDataFlowHint
          sourceLabel={t('designer.binding.vizMapping.tree.source')}
          targetLabel={t('designer.binding.vizMapping.tree.target')}
          description={t('designer.binding.vizMapping.tree.description')}
        />
        <FieldSelect label={t('designer.binding.vizMapping.idField')} hint={t('designer.binding.vizMapping.idFieldHint')} value={mapping.idField} fields={availableFields} onChange={(idField) => onChange({ ...mapping, idField })} />
        <FieldSelect label={t('designer.binding.vizMapping.labelField')} hint={t('designer.binding.vizMapping.labelFieldHint')} value={mapping.labelField} fields={availableFields} onChange={(labelField) => onChange({ ...mapping, labelField })} />
        <FieldSelect
          label={t('designer.binding.vizMapping.parentIdField')}
          hint={t('designer.binding.vizMapping.parentIdFieldHint')}
          value={mapping.parentIdField ?? ''}
          fields={availableFields}
          allowEmpty
          onChange={(parentIdField) => onChange({
            ...mapping,
            ...(parentIdField ? { parentIdField } : { parentIdField: undefined }),
          })}
        />
      </div>
    );
  }

  if (mapping.kind === 'timeline' || mapping.kind === 'gantt') {
    return (
      <div className="space-y-3">
        <BindingDataFlowHint
          sourceLabel={t('designer.binding.vizMapping.tree.source')}
          targetLabel={t(mapping.kind === 'gantt' ? 'designer.binding.vizMapping.gantt.target' : 'designer.binding.vizMapping.timeline.target')}
          description={t('designer.binding.vizMapping.timeline.description')}
        />
        <FieldSelect label={t('designer.binding.vizMapping.titleField')} value={mapping.titleField} fields={availableFields} onChange={(titleField) => onChange({ ...mapping, titleField })} />
        <FieldSelect label={t('designer.binding.vizMapping.startDateField')} value={mapping.startField} fields={availableFields} onChange={(startField) => onChange({ ...mapping, startField })} />
        <FieldSelect label={t('designer.binding.vizMapping.endDateField')} hint={t('designer.binding.vizMapping.endDateHint')} value={mapping.endField ?? ''} fields={availableFields} allowEmpty onChange={(endField) => onChange({ ...mapping, ...(endField ? { endField } : { endField: undefined }) })} />
        <FieldSelect label={t('designer.binding.vizMapping.descriptionField')} hint={t('designer.binding.vizMapping.descriptionHint')} value={mapping.descriptionField ?? ''} fields={availableFields} allowEmpty onChange={(descriptionField) => onChange({ ...mapping, ...(descriptionField ? { descriptionField } : { descriptionField: undefined }) })} />
        {mapping.kind === 'gantt' ? (
          <FieldSelect
            label={t('designer.binding.vizMapping.progressField')}
            hint={t('designer.binding.vizMapping.progressHint')}
            value={mapping.progressField ?? ''}
            fields={availableFields}
            allowEmpty
            onChange={(progressField) => onChange({ ...mapping, ...(progressField ? { progressField } : { progressField: undefined }) })}
          />
        ) : null}
      </div>
    );
  }

  if (mapping.kind === 'kanban') {
    return (
      <div className="space-y-3">
        <BindingDataFlowHint
          sourceLabel={t('designer.binding.vizMapping.tree.source')}
          targetLabel={t('designer.binding.vizMapping.kanban.target')}
          description={t('designer.binding.vizMapping.kanban.description')}
        />
        <FieldSelect label={t('designer.binding.vizMapping.cardIdField')} value={mapping.cardIdField} fields={availableFields} onChange={(cardIdField) => onChange({ ...mapping, cardIdField })} />
        <FieldSelect label={t('designer.binding.vizMapping.cardTitleField')} value={mapping.cardTitleField} fields={availableFields} onChange={(cardTitleField) => onChange({ ...mapping, cardTitleField })} />
        <FieldSelect label={t('designer.binding.vizMapping.cardColumnField')} hint={t('designer.binding.vizMapping.cardColumnHint')} value={mapping.cardColumnField} fields={availableFields} onChange={(cardColumnField) => onChange({ ...mapping, cardColumnField })} />
        <FieldSelect label={t('designer.binding.vizMapping.descriptionField')} hint={t('designer.binding.vizMapping.optional')} value={mapping.cardDescriptionField ?? ''} fields={availableFields} allowEmpty onChange={(cardDescriptionField) => onChange({ ...mapping, ...(cardDescriptionField ? { cardDescriptionField } : { cardDescriptionField: undefined }) })} />

        <FormSection
          title={t('designer.binding.vizMapping.columnOrder')}
          hint={t('designer.binding.vizMapping.columnOrderHint')}
          divided
        >
          {(mapping.columnOrder ?? []).map((column, index) => (
            <div key={`kanban-col-${index}`} className="flex items-end gap-2">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                <FormField label={t('designer.binding.vizMapping.statusValue')}>
                  <UiInput
                    size="sm"
                    value={column.id}
                    ariaLabel={t('designer.binding.vizMapping.statusValue')}
                    autoDir={false}
                    dir="ltr"
                    onChange={(event) => {
                      const next = [...(mapping.columnOrder ?? [])];
                      next[index] = { ...column, id: event.target.value };
                      onChange({ ...mapping, columnOrder: next });
                    }}
                    placeholder="todo"
                  />
                </FormField>
                <FormField label={t('designer.binding.vizMapping.columnTitle')}>
                  <UiInput
                    size="sm"
                    value={column.title}
                    ariaLabel={t('designer.binding.vizMapping.columnTitle')}
                    onChange={(event) => {
                      const next = [...(mapping.columnOrder ?? [])];
                      next[index] = { ...column, title: event.target.value };
                      onChange({ ...mapping, columnOrder: next });
                    }}
                    placeholder={t('designer.binding.vizMapping.columnTitlePlaceholder')}
                  />
                </FormField>
              </div>
              <AppButton
                type="button"
                intent="destructive-soft"
                size="icon-sm"
                aria-label={text('designer.binding.vizMapping.removeColumn', { name: column.title || column.id || index + 1 })}
                onClick={() => onChange({
                  ...mapping,
                  columnOrder: (mapping.columnOrder ?? []).filter((_, i) => i !== index),
                })}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </AppButton>
            </div>
          ))}
          {(mapping.columnOrder ?? []).length === 0 ? (
            <p className={`ps-[4px] text-sm ${TEXT_SECONDARY_CLASS}`}>{t('designer.binding.vizMapping.columnOrderEmpty')}</p>
          ) : null}
          <div>
            <AppButton
              type="button"
              intent="secondary"
              size="sm"
              onClick={() => onChange({
                ...mapping,
                columnOrder: [...(mapping.columnOrder ?? []), { id: `col${(mapping.columnOrder ?? []).length + 1}`, title: 'New column' }],
              })}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('designer.binding.vizMapping.addColumn')}
            </AppButton>
          </div>
        </FormSection>
      </div>
    );
  }

  const sheetMapping = mapping as DesignerVizSheetFieldMapping;
  return (
    <div className="space-y-3">
      <BindingDataFlowHint
        sourceLabel={t('designer.binding.vizMapping.tree.source')}
        targetLabel={t('designer.binding.vizMapping.sheet.target')}
        description={t('designer.binding.vizMapping.sheet.description')}
      />
      {sheetMapping.columns.map((column, index) => (
        <FormSection
          key={`sheet-col-${index}`}
          title={text('designer.binding.vizMapping.columnNumber', { number: index + 1 })}
          divided
          headerExtra={(
            <AppButton
              type="button"
              intent="destructive-soft"
              size="icon-sm"
              disabled={sheetMapping.columns.length <= 1}
              aria-label={text('designer.binding.vizMapping.removeColumn', { name: column.header || index + 1 })}
              onClick={() => onChange({ ...sheetMapping, columns: sheetMapping.columns.filter((_, i) => i !== index) })}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </AppButton>
          )}
        >
          <div className="grid gap-2 sm:grid-cols-3">
            <FormField label={t('designer.binding.vizMapping.headerShown')}>
              <UiInput
                size="sm"
                ariaLabel={t('designer.binding.vizMapping.headerShown')}
                value={column.header}
                onChange={(event) => {
                  const next = [...sheetMapping.columns];
                  next[index] = { ...column, header: event.target.value };
                  onChange({ ...sheetMapping, columns: next });
                }}
              />
            </FormField>
            <FormField label={t('designer.binding.vizMapping.apiField')}>
              <UiSelect
                size="sm"
                ariaLabel={t('designer.binding.vizMapping.apiField')}
                value={column.field}
                onChange={(event) => {
                  const field = event.target.value;
                  const next = [...sheetMapping.columns];
                  next[index] = {
                    ...column,
                    field,
                    header: column.header === humanizeField(column.field) || column.header === column.field
                      ? humanizeField(field)
                      : column.header,
                  };
                  onChange({ ...sheetMapping, columns: next });
                }}
              >
                {(availableFields.length > 0 ? availableFields : [column.field]).map((field) => (
                  <option key={field} value={field}>{field}</option>
                ))}
              </UiSelect>
            </FormField>
            <FormField label={t('designer.binding.vizMapping.columnType')}>
              <UiSelect
                size="sm"
                ariaLabel={t('designer.binding.vizMapping.columnType')}
                value={column.type ?? 'text'}
                onChange={(event) => {
                  const type = event.target.value as 'text' | 'number' | 'select' | 'formula';
                  const next = [...sheetMapping.columns];
                  next[index] = {
                    ...column,
                    type,
                    ...(type === 'formula' ? {} : { formula: undefined }),
                    ...(type === 'select' ? {} : { options: undefined }),
                  };
                  onChange({ ...sheetMapping, columns: next });
                }}
              >
                <option value="text">{t('designer.binding.vizMapping.type.text')}</option>
                <option value="number">{t('designer.binding.vizMapping.type.number')}</option>
                <option value="select">{t('designer.binding.vizMapping.type.select')}</option>
                <option value="formula">{t('designer.binding.vizMapping.type.formula')}</option>
              </UiSelect>
            </FormField>
          </div>
          {column.type === 'formula' ? (
            <FormField label={t('designer.binding.vizMapping.type.formula')}>
              <UiInput
                size="sm"
                ariaLabel={t('designer.binding.vizMapping.type.formula')}
                autoDir={false}
                dir="ltr"
                placeholder="= qty * price"
                value={column.formula ?? ''}
                onChange={(event) => {
                  const next = [...sheetMapping.columns];
                  next[index] = { ...column, formula: event.target.value };
                  onChange({ ...sheetMapping, columns: next });
                }}
              />
            </FormField>
          ) : null}
          {column.type === 'select' ? (
            <FormField
              label={t('designer.binding.vizMapping.selectOptions')}
              hint={t('designer.binding.vizMapping.selectOptionsHint')}
            >
              <UiInput
                size="sm"
                ariaLabel={t('designer.binding.vizMapping.selectOptions')}
                placeholder="todo, doing, done"
                value={(column.options ?? []).join(', ')}
                onChange={(event) => {
                  const next = [...sheetMapping.columns];
                  next[index] = {
                    ...column,
                    options: event.target.value.split(',').map((entry) => entry.trim()).filter(Boolean),
                  };
                  onChange({ ...sheetMapping, columns: next });
                }}
              />
            </FormField>
          ) : null}
          {document && bindingDefinitions ? (
            <InspectorDynamicActionsField
              document={document}
              bindingDefinitions={bindingDefinitions}
              trueActions={column.onCellChangeAction ?? []}
              onChange={(nextActions) => {
                const next = [...sheetMapping.columns];
                next[index] = {
                  ...column,
                  onCellChangeAction: nextActions,
                };
                onChange({ ...sheetMapping, columns: next });
              }}
            />
          ) : null}
        </FormSection>
      ))}
      <AppButton
        type="button"
        intent="secondary"
        size="sm"
        onClick={() => {
          const nextField = availableFields.find((field) => !sheetMapping.columns.some((column) => column.field === field)) ?? 'value';
          onChange({
            ...sheetMapping,
            columns: [...sheetMapping.columns, { header: humanizeField(nextField), field: nextField, type: 'text' }],
          });
        }}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden />
        {t('designer.binding.vizMapping.addColumn')}
      </AppButton>
    </div>
  );
};
