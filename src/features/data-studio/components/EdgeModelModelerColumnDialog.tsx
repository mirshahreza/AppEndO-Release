import React, { useEffect, useState } from 'react';
import { Columns3, KeyRound, RotateCcw } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type {
  ColumnFormWidget,
  ColumnFormWidgetProps,
  ColumnFilterRole,
  ColumnSearchRole,
  EdgeModelColumn,
  EdgeModelDefinition,
  EdgeModelStudioColumnMeta,
  RelationFormWidget,
} from '../../../shared/api/contracts/data-api';
import {
  COLUMN_FORM_WIDGET_AUTO_SELECT_VALUE,
  COLUMN_FORM_WIDGET_OPTIONS,
  COLUMN_FILTER_ROLE_OPTIONS,
  COLUMN_SEARCH_ROLE_OPTIONS,
  applyColumnFormWidgetPropDefaults,
  createEmptyColumnFormWidgetProps,
  relationFormWidgetOptionsForKind,
  resolveBelongsToFormWidget,
} from '../../../shared/api/contracts/data-api';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import {
  AppButton,
  FloatingPanelShell,
  FormField,
  FormSection,
  UiCheckbox,
  UiInput,
  UiSelect,
  UiTextarea,
  FormHelpEndUserEditor,
} from '../../../shared/ui';
import { dataHelpColumnKey } from '../../../shared/lib/dataHelpTranslations';
import { TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { NavigationIconPickerDialog } from '../../../shared/ui/NavigationIconPickerDialog';
import {
  normalizeRelationAttachedFields,
  validateRelationAttachedFields,
  type RelationAttachedField,
} from '../lib/belongsToAttachedFields';
import { formatDialogMessage } from '../lib/dialogMessage';
import {
  formatColumnDisplayNameFormula,
  isColumnDisplayNameFormula,
  normalizeColumnDisplayLabelForStorage,
  resolveColumnDisplayName,
} from '../lib/resolveColumnDisplayName';
import {
  MODELER_FLOATING_PANEL_HEADER_BAND_CLASS,
  MODELER_FLOATING_PANEL_HEADER_CLASS,
  MODELER_FLOATING_PANEL_TITLE_CLASS,
  MODELER_PANEL_BORDER_COLUMN_CLASS,
} from '../../../shared/data-studio/modelerChipStyles';
import { ColumnFormWidgetPropsFields } from './ColumnFormWidgetPropsFields';
import { EdgeModelBelongsToAttachedFieldsEditor } from './EdgeModelBelongsToAttachedFieldsEditor';
import {
  ColumnHistoryFields,
  type ColumnHistoryForm,
} from './EdgeModelHistoryFields';
import {
  PROPERTIES_FIELD_GRID_CLASS,
  PROPERTIES_PANEL_SHELL_CLASS,
  PropertiesIconField,
  PropertiesPanelBody,
  PropertiesPanelFooter,
  PropertiesSummaryItem,
} from './ModelerPropertiesParts';

const PANEL_BOUNDS = {
  minWidth: 720,
  maxWidth: 1280,
  minHeight: 640,
  maximizeInset: 24,
};

type EdgeModelModelerColumnStudioForm = {
  displayLabel: string;
  icon: string;
  /** Scalar column widget (non-FK). Empty means Auto (by type). */
  formWidget: ColumnFormWidget | '';
  formWidgetProps: ColumnFormWidgetProps;
  /**
   * Belongs-to FK picker widget (stored on associationMeta).
   * Empty is normalized to Select when the column has a relation.
   */
  relationFormWidget: RelationFormWidget | '';
  /** Required in generated forms. Forced true when the column is not nullable. */
  required: boolean;
  searchRole: ColumnSearchRole;
  filterRole: ColumnFilterRole;
  developerNotes: string;
  /** Belongs-to attached target fields (only when this column is an FK). */
  attachedFields: RelationAttachedField[];
  cubeMeasureEnabled: boolean;
  cubeAggregation: NonNullable<EdgeModelStudioColumnMeta['cubeMeasure']>['aggregation'];
  cubeAdditivity: NonNullable<EdgeModelStudioColumnMeta['cubeMeasure']>['additivity'];
  cubeSemiAdditiveOver: string;
  history: ColumnHistoryForm;
};

type EdgeModelModelerColumnBelongsToAttach = {
  foreignKey: string;
  associationAs: string;
  targetModel: Pick<EdgeModelDefinition, 'objectName' | 'labels' | 'columns' | 'primaryKey'>;
};

type EdgeModelModelerColumnDialogProps = {
  open: boolean;
  objectName: string;
  column: EdgeModelColumn | null;
  initialValues: EdgeModelModelerColumnStudioForm;
  belongsToAttach?: EdgeModelModelerColumnBelongsToAttach | null;
  lifecycleField?: string | null;
  onSave: (values: EdgeModelModelerColumnStudioForm) => void;
  onClose: () => void;
};

const AGGREGATIONS = ['sum', 'count', 'avg', 'min', 'max', 'countDistinct', 'lastNonEmpty'] as const;
const ADDITIVITIES = ['additive', 'semi-additive'] as const;

export const EdgeModelModelerColumnDialog: React.FC<EdgeModelModelerColumnDialogProps> = ({
  open,
  objectName,
  column,
  initialValues,
  belongsToAttach = null,
  lifecycleField = null,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState<EdgeModelModelerColumnStudioForm | null>(null);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [attachedFieldsError, setAttachedFieldsError] = useState<string | null>(null);
  const t = useOptionalCultureT();
  const columnName = column?.name ?? null;

  useEffect(() => {
    if (!open || !columnName) {
      setForm(null);
      setIconPickerOpen(false);
      setAttachedFieldsError(null);
      return;
    }
    // Seed once per open/column; do not reset while editing if parent draft refreshes.
    setForm({
      ...initialValues,
      formWidgetProps: applyColumnFormWidgetPropDefaults(
        initialValues.formWidget,
        initialValues.formWidgetProps,
      ),
      relationFormWidget: belongsToAttach
        ? resolveBelongsToFormWidget(initialValues.relationFormWidget)
        : '',
      attachedFields: normalizeRelationAttachedFields(
        initialValues.attachedFields,
        belongsToAttach?.foreignKey ?? '',
      ),
    });
    setIconPickerOpen(false);
    setAttachedFieldsError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: seed on open/column only
  }, [columnName, open]);

  if (!open || !column || !form) {
    return null;
  }

  const fieldName = column.name;
  const displayNameFormula = formatColumnDisplayNameFormula(fieldName);
  const displayNameUntouched = isColumnDisplayNameFormula(form.displayLabel, fieldName);
  const displayNameInputValue = displayNameUntouched ? displayNameFormula : form.displayLabel;
  const resolvedDisplayName = resolveColumnDisplayName(fieldName, t, form.displayLabel);

  const requiredLocked = !column.allowNull;
  const requiredChecked = requiredLocked || form.required;
  const patch = (partial: Partial<EdgeModelModelerColumnStudioForm>) => {
    setForm((current) => (current ? { ...current, ...partial } : current));
  };

  const handleSave = () => {
    const attachedFields = belongsToAttach
      ? normalizeRelationAttachedFields(form.attachedFields, belongsToAttach.foreignKey)
      : [];
    if (belongsToAttach) {
      const attachError = validateRelationAttachedFields(
        attachedFields,
        belongsToAttach.foreignKey,
      );
      if (attachError) {
        setAttachedFieldsError(formatDialogMessage(t, attachError));
        return;
      }
    }

    onSave({
      displayLabel: normalizeColumnDisplayLabelForStorage(fieldName, form.displayLabel),
      icon: form.icon.trim(),
      formWidget: belongsToAttach ? '' : form.formWidget,
      formWidgetProps: belongsToAttach
        ? createEmptyColumnFormWidgetProps()
        : applyColumnFormWidgetPropDefaults(form.formWidget, form.formWidgetProps),
      relationFormWidget: belongsToAttach
        ? resolveBelongsToFormWidget(form.relationFormWidget)
        : '',
      required: requiredLocked ? true : form.required,
      searchRole: form.searchRole,
      filterRole: form.filterRole,
      developerNotes: form.developerNotes,
      attachedFields,
      cubeMeasureEnabled: form.cubeMeasureEnabled,
      cubeAggregation: form.cubeAdditivity === 'semi-additive' ? 'lastNonEmpty' : form.cubeAggregation,
      cubeAdditivity: form.cubeAdditivity,
      cubeSemiAdditiveOver: form.cubeSemiAdditiveOver,
      history: form.history,
    });
    onClose();
  };

  const searchRoleLabel = (role: ColumnSearchRole) => t(`dataStudio.columnProps.search.${role}`);
  const filterRoleLabel = (role: ColumnFilterRole) => t(`dataStudio.listAccess.filterRole.${role}`);

  return (
    <>
      <FloatingPanelShell
        open={open}
        onClose={onClose}
        title={t('dataStudio.columnProps.title')}
        titleIcon={<Columns3 className="h-3.5 w-3.5 text-indigo-600" />}
        bounds={PANEL_BOUNDS}
        defaultWidth={960}
        defaultHeight={780}
        initialPosition="center"
        initialMaximized
        dragFromHeaderOnly
        enableDrag
        enableResize
        enableMaximize
        shellClassName={PROPERTIES_PANEL_SHELL_CLASS}
        borderClassName={MODELER_PANEL_BORDER_COLUMN_CLASS}
        headerClassName={MODELER_FLOATING_PANEL_HEADER_CLASS}
        titleClassName={MODELER_FLOATING_PANEL_TITLE_CLASS}
        headerBand={(
          <div className={MODELER_FLOATING_PANEL_HEADER_BAND_CLASS}>
            {form.icon.trim() ? (
              <NavigationIcon iconRef={form.icon} className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
            ) : (
              <Columns3 className={cn('h-3.5 w-3.5 shrink-0', TEXT_MUTED_CLASS)} aria-hidden="true" />
            )}
            <bdi dir="ltr" className={cn('min-w-0 truncate font-mono text-sm font-semibold', TEXT_STRONG_CLASS)}>
              {column.name}
            </bdi>
            {column.isPrimaryKey ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-700">
                <KeyRound className="h-3 w-3" aria-hidden="true" />
                {t('dataStudio.identity.primaryKey')}
              </span>
            ) : null}
            {belongsToAttach ? (
              <span className="shrink-0 text-xs font-semibold text-emerald-700">
                {t('dataStudio.columnProps.foreignKey')}
              </span>
            ) : null}
          </div>
        )}
        footer={<PropertiesPanelFooter onCancel={onClose} onSave={handleSave} />}
      >
        <PropertiesPanelBody
          summary={(
            <>
              <PropertiesSummaryItem label={t('dataStudio.columnProps.column')} value={column.name} code />
              <PropertiesSummaryItem label={t('dataStudio.columnProps.field')} value={column.field} code />
              <PropertiesSummaryItem label={t('dataStudio.props.resolvedLabel')} value={resolvedDisplayName} />
              <PropertiesSummaryItem label={t('dataStudio.columnProps.nativeType')} value={column.dataType} code />
              <PropertiesSummaryItem label={t('dataStudio.columnProps.runtimeType')} value={column.sequelizeType} code />
              <PropertiesSummaryItem
                label={t('dataStudio.columnProps.empty')}
                value={t(column.allowNull
                  ? 'dataStudio.columnProps.empty.allowed'
                  : 'dataStudio.columnProps.empty.notAllowed')}
              />
              <PropertiesSummaryItem
                label={t('dataStudio.columnProps.search')}
                value={searchRoleLabel(form.searchRole)}
              />
              <PropertiesSummaryItem
                label={t('dataStudio.columnProps.filter')}
                value={filterRoleLabel(form.filterRole)}
              />
            </>
          )}
        >
          <FormSection
            title={t('dataStudio.columnProps.labels')}
            hint={t('dataStudio.columnProps.labelsHint')}
          >
            <div className={PROPERTIES_FIELD_GRID_CLASS}>
              <FormField
                label={t('dataStudio.props.displayName')}
                hint={t('dataStudio.columnProps.displayNameHint')}
                className="min-w-0"
              >
                <div className="flex w-full min-w-0 items-center gap-2">
                  <UiInput
                    size="sm"
                    aiAssist={false}
                    className={cn('block min-w-0 flex-1', displayNameUntouched && 'font-mono')}
                    dir={displayNameUntouched ? 'ltr' : undefined}
                    value={displayNameInputValue}
                    onChange={(event) => patch({
                      displayLabel: normalizeColumnDisplayLabelForStorage(fieldName, event.target.value),
                    })}
                    placeholder={displayNameFormula}
                    ariaLabel={t('dataStudio.props.displayName')}
                  />
                  {!displayNameUntouched ? (
                    <AppButton
                      type="button"
                      size="sm"
                      intent="secondary"
                      className="shrink-0"
                      onClick={() => patch({ displayLabel: '' })}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {t('dataStudio.columnProps.resetName')}
                    </AppButton>
                  ) : null}
                </div>
              </FormField>

              <div className="flex min-w-0 items-start gap-3">
                <FormField
                  label={t('dataStudio.columnProps.placeholder')}
                  hint={t('dataStudio.columnProps.placeholderHint')}
                  className="min-w-0 flex-1"
                >
                  <UiInput
                    size="sm"
                    aiAssist={false}
                    className="block w-full min-w-0"
                    value={form.formWidgetProps.placeholder ?? ''}
                    onChange={(event) => patch({
                      formWidgetProps: { ...form.formWidgetProps, placeholder: event.target.value },
                    })}
                    ariaLabel={t('dataStudio.columnProps.placeholder')}
                  />
                </FormField>
                <PropertiesIconField
                  icon={form.icon}
                  hint={t('dataStudio.columnProps.iconHint')}
                  iconClassName="text-indigo-600"
                  onChoose={() => setIconPickerOpen(true)}
                  onClear={() => patch({ icon: '' })}
                />
              </div>
            </div>
          </FormSection>

          <FormSection
            title={t('dataStudio.columnProps.forms')}
            divided
            hint={t('dataStudio.columnProps.formsHint')}
          >
            <div className={PROPERTIES_FIELD_GRID_CLASS}>
              <FormField
                label={t('dataStudio.columnProps.search')}
                hint={t('dataStudio.columnProps.searchHint')}
                className="min-w-0"
              >
                <UiSelect
                  size="sm"
                  className="block w-full min-w-0"
                  value={form.searchRole}
                  onChange={(event) => patch({ searchRole: event.target.value as ColumnSearchRole })}
                  ariaLabel={t('dataStudio.columnProps.search')}
                >
                  {COLUMN_SEARCH_ROLE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{searchRoleLabel(option.value)}</option>
                  ))}
                </UiSelect>
              </FormField>
              <FormField
                label={t('dataStudio.columnProps.filter')}
                hint={t('dataStudio.columnProps.filterHint')}
                className="min-w-0"
              >
                <UiSelect
                  size="sm"
                  className="block w-full min-w-0"
                  value={form.filterRole}
                  onChange={(event) => patch({ filterRole: event.target.value as ColumnFilterRole })}
                  ariaLabel={t('dataStudio.columnProps.filter')}
                >
                  {COLUMN_FILTER_ROLE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{filterRoleLabel(option.value)}</option>
                  ))}
                </UiSelect>
              </FormField>

              <FormField
                label={t('dataStudio.props.formWidget')}
                hint={t(belongsToAttach
                  ? 'dataStudio.columnProps.widgetRelationHint'
                  : 'dataStudio.columnProps.widgetHint')}
                className="min-w-0"
              >
                {belongsToAttach ? (
                  <UiSelect
                    size="sm"
                    className="block w-full min-w-0"
                    value={resolveBelongsToFormWidget(form.relationFormWidget)}
                    onChange={(event) => patch({
                      relationFormWidget: event.target.value as RelationFormWidget,
                    })}
                    ariaLabel={t('dataStudio.props.formWidget')}
                  >
                    {relationFormWidgetOptionsForKind('belongsTo').map((option) => (
                      <option key={option.value} value={option.value}>
                        {t(`dataStudio.formWidget.relation.${option.value}`)}
                      </option>
                    ))}
                  </UiSelect>
                ) : (
                  <UiSelect
                    size="sm"
                    className="block w-full min-w-0"
                    value={form.formWidget || COLUMN_FORM_WIDGET_AUTO_SELECT_VALUE}
                    onChange={(event) => {
                      const raw = event.target.value;
                      const next = (
                        raw === COLUMN_FORM_WIDGET_AUTO_SELECT_VALUE ? '' : raw
                      ) as ColumnFormWidget | '';
                      patch({
                        formWidget: next,
                        formWidgetProps: applyColumnFormWidgetPropDefaults(next, form.formWidgetProps),
                      });
                    }}
                    ariaLabel={t('dataStudio.props.formWidget')}
                  >
                    <option value={COLUMN_FORM_WIDGET_AUTO_SELECT_VALUE}>
                      {t('dataStudio.props.widgetAutoByType')}
                    </option>
                    {COLUMN_FORM_WIDGET_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {t(`dataStudio.formWidget.column.${option.value}`)}
                      </option>
                    ))}
                  </UiSelect>
                )}
              </FormField>

              <FormField
                label={t('dataStudio.columnProps.required')}
                hint={t(requiredLocked
                  ? 'dataStudio.columnProps.requiredLocked'
                  : 'dataStudio.columnProps.requiredHint')}
                className="min-w-0"
              >
                <div className="flex min-h-8 items-center">
                  <UiCheckbox
                    size="sm"
                    checked={requiredChecked}
                    disabled={requiredLocked}
                    onChange={(event) => patch({ required: event.target.checked })}
                  >
                    {t('dataStudio.columnProps.requiredCheck')}
                  </UiCheckbox>
                </div>
              </FormField>

              {!belongsToAttach && form.formWidget ? (
                <div className="min-w-0 sm:col-span-2">
                  <ColumnFormWidgetPropsFields
                    widget={form.formWidget}
                    value={form.formWidgetProps}
                    onChange={(formWidgetProps) => patch({ formWidgetProps })}
                  />
                </div>
              ) : null}
            </div>
          </FormSection>

          <FormSection
            title={t('dataStudio.columnProps.notes')}
            divided
            hint={t('dataStudio.columnProps.notesHint')}
          >
            <div className="grid w-full min-w-0 grid-cols-1 gap-3">
              <FormField
                label={t('dataStudio.props.devNotes')}
                hint={t('dataStudio.props.devNotesHint')}
                className="min-w-0"
              >
                <UiTextarea
                  size="sm"
                  aiAssist={false}
                  className="block w-full min-w-0 resize-none !overflow-y-auto"
                  value={form.developerNotes}
                  onChange={(event) => patch({ developerNotes: event.target.value })}
                  ariaLabel={t('dataStudio.props.devNotes')}
                  rows={2}
                />
              </FormField>
              <FormHelpEndUserEditor
                helpKey={dataHelpColumnKey(objectName, column.name)}
                subjectLabel={column.name}
              />
            </div>
          </FormSection>

          <FormSection
            title={t('dataStudio.columnProps.measure')}
            divided
            hint={t('dataStudio.columnProps.measureHint')}
          >
            <div className={PROPERTIES_FIELD_GRID_CLASS}>
              <UiCheckbox
                size="sm"
                className="sm:col-span-2"
                checked={form.cubeMeasureEnabled}
                onChange={(event) => patch({ cubeMeasureEnabled: event.target.checked })}
              >
                {t('dataStudio.columnProps.measureCheck')}
              </UiCheckbox>
              <FormField label={t('dataStudio.columnProps.aggregation')} className="min-w-0">
                <UiSelect
                  size="sm"
                  className="block w-full min-w-0"
                  value={form.cubeAggregation}
                  onChange={(event) => patch({
                    cubeAggregation: event.target.value as EdgeModelModelerColumnStudioForm['cubeAggregation'],
                  })}
                  disabled={!form.cubeMeasureEnabled}
                  ariaLabel={t('dataStudio.columnProps.aggregation')}
                >
                  {AGGREGATIONS.map((item) => (
                    <option key={item} value={item}>{t(`dataStudio.columnProps.aggregation.${item}`)}</option>
                  ))}
                </UiSelect>
              </FormField>
              <FormField label={t('dataStudio.columnProps.additivity')} className="min-w-0">
                <UiSelect
                  size="sm"
                  className="block w-full min-w-0"
                  value={form.cubeAdditivity}
                  onChange={(event) => {
                    const cubeAdditivity = event.target.value as EdgeModelModelerColumnStudioForm['cubeAdditivity'];
                    patch({
                      cubeAdditivity,
                      ...(cubeAdditivity === 'semi-additive' ? { cubeAggregation: 'lastNonEmpty' as const } : {}),
                    });
                  }}
                  disabled={!form.cubeMeasureEnabled}
                  ariaLabel={t('dataStudio.columnProps.additivity')}
                >
                  {ADDITIVITIES.map((item) => (
                    <option key={item} value={item}>{t(`dataStudio.columnProps.additivity.${item}`)}</option>
                  ))}
                </UiSelect>
              </FormField>
              {form.cubeAdditivity === 'semi-additive' ? (
                <FormField
                  label={t('dataStudio.columnProps.timeRelation')}
                  hint={t('dataStudio.columnProps.timeRelationHint')}
                  className="min-w-0 sm:col-span-2"
                >
                  <UiInput
                    size="sm"
                    aiAssist={false}
                    autoDir={false}
                    dir="ltr"
                    className="block w-full min-w-0 font-mono"
                    value={form.cubeSemiAdditiveOver}
                    disabled={!form.cubeMeasureEnabled}
                    onChange={(event) => patch({ cubeSemiAdditiveOver: event.target.value })}
                    ariaLabel={t('dataStudio.columnProps.timeRelation')}
                    placeholder="period"
                  />
                </FormField>
              ) : null}
            </div>
          </FormSection>

          <ColumnHistoryFields
            value={form.history}
            onChange={(history) => patch({ history })}
            isLifecycle={Boolean(lifecycleField && column.name === lifecycleField)}
          />

          {belongsToAttach ? (
            <EdgeModelBelongsToAttachedFieldsEditor
              foreignKey={belongsToAttach.foreignKey}
              associationAs={belongsToAttach.associationAs}
              targetModel={belongsToAttach.targetModel}
              value={form.attachedFields}
              error={attachedFieldsError}
              divided
              onChange={(attachedFields) => {
                setAttachedFieldsError(null);
                patch({ attachedFields });
              }}
            />
          ) : null}
        </PropertiesPanelBody>
      </FloatingPanelShell>

      <NavigationIconPickerDialog
        open={iconPickerOpen}
        selectedIcon={form.icon.trim() || undefined}
        onClose={() => setIconPickerOpen(false)}
        onSelect={(iconRef) => {
          patch({ icon: iconRef });
          setIconPickerOpen(false);
        }}
      />
    </>
  );
};
