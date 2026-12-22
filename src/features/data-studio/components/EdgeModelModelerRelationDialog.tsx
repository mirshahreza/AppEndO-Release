import React, { useEffect, useState } from 'react';
import { Waypoints } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type {
  EdgeModelColumn,
  EdgeModelStudioAssociationMeta,
  RelationFormWidget,
  RelationTargetFilterCondition,
} from '../../../shared/api/contracts/data-api';
import {
  RELATION_FORM_WIDGET_AUTO_SELECT_VALUE,
  defaultRelationFormWidgetLabel,
  formatRelationTargetFilterCondition,
  normalizeRelationTargetFilter,
  relationFormWidgetOptionsForKind,
  resolveRelationFormWidgetForKind,
  type RelationWidgetKindHint,
} from '../../../shared/api/contracts/data-api';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import {
  FloatingPanelShell,
  FormField,
  FormSection,
  UiCheckbox,
  UiInput,
  UiSelect,
  UiTextarea,
  FormHelpEndUserEditor,
} from '../../../shared/ui';
import { dataHelpRelationKey } from '../../../shared/lib/dataHelpTranslations';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { NavigationIconPickerDialog } from '../../../shared/ui/NavigationIconPickerDialog';
import {
  MODELER_FLOATING_PANEL_HEADER_BAND_CLASS,
  MODELER_FLOATING_PANEL_HEADER_CLASS,
  MODELER_FLOATING_PANEL_TITLE_CLASS,
  MODELER_PANEL_BORDER_RELATION_CLASS,
} from '../../../shared/data-studio/modelerChipStyles';
import type { RelationsDatasheetRow } from '../lib/relationsDatasheetRows';
import { EdgeModelRelationTargetFilterEditor } from './EdgeModelRelationTargetFilterEditor';
import {
  AssociationHistoryFields,
  type AssociationHistoryForm,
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
  minHeight: 700,
  maximizeInset: 24,
};

type EdgeModelModelerRelationStudioForm = {
  displayLabel: string;
  icon: string;
  formWidget: RelationFormWidget | '';
  targetFilter: RelationTargetFilterCondition[];
  developerNotes: string;
  cubeDimensionEnabled: boolean;
  cubeIsTimeDimension: boolean;
  cubeHierarchyName: string;
  cubeHierarchyLevels: string;
  cubeAttributes: string;
  history: AssociationHistoryForm;
};

const parseCsvFields = (value: string): string[] => (
  value.split(',').map((item) => item.trim()).filter(Boolean)
);

export const cubeDimensionFromRelationForm = (
  form: Pick<
    EdgeModelModelerRelationStudioForm,
    'cubeDimensionEnabled' | 'cubeIsTimeDimension' | 'cubeHierarchyName' | 'cubeHierarchyLevels' | 'cubeAttributes'
  >,
): NonNullable<EdgeModelStudioAssociationMeta['cubeDimension']> | null => {
  if (!form.cubeDimensionEnabled) {
    return null;
  }
  const levels = parseCsvFields(form.cubeHierarchyLevels);
  const attributes = parseCsvFields(form.cubeAttributes);
  if (levels.length === 0 && attributes.length === 0) {
    return null;
  }
  return {
    ...(levels.length > 0
      ? { hierarchies: [{ name: form.cubeHierarchyName.trim() || 'Default', levels }] }
      : {}),
    ...(attributes.length > 0 ? { attributes } : {}),
    ...(form.cubeIsTimeDimension ? { isTimeDimension: true } : {}),
  };
};

const kindHintForRow = (row: RelationsDatasheetRow): RelationWidgetKindHint => {
  if (row.nature === 'physical') {
    return 'physical';
  }
  return row.association.kind;
};

type EdgeModelModelerRelationDialogProps = {
  open: boolean;
  objectName: string;
  row: RelationsDatasheetRow | null;
  /** Target model columns for belongs-to allowed-row filters. */
  targetColumns?: ReadonlyArray<Pick<EdgeModelColumn, 'name' | 'dataType'>>;
  initialValues: EdgeModelModelerRelationStudioForm;
  onSave: (values: EdgeModelModelerRelationStudioForm) => void;
  onClose: () => void;
};

const splitLines = (value: string): string[] => (
  value.split(' · ').map((part) => part.trim().replace(/^via /, '')).filter(Boolean)
);

/** The control Auto stands for; the default is stated by label in the shared catalog. */
const defaultWidgetForKind = (kind: RelationWidgetKindHint): RelationFormWidget => {
  const label = defaultRelationFormWidgetLabel(kind);
  return relationFormWidgetOptionsForKind(kind).find((option) => option.label === label)?.value ?? 'select';
};

export const EdgeModelModelerRelationDialog: React.FC<EdgeModelModelerRelationDialogProps> = ({
  open,
  objectName,
  row,
  targetColumns = [],
  initialValues,
  onSave,
  onClose,
}) => {
  const t = useOptionalCultureT();
  const [form, setForm] = useState<EdgeModelModelerRelationStudioForm | null>(null);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const rowKey = row?.key ?? null;

  useEffect(() => {
    if (!open || !rowKey) {
      setForm(null);
      setIconPickerOpen(false);
      return;
    }
    setForm({ ...initialValues });
    setIconPickerOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed on open/row only
  }, [open, rowKey]);

  if (!open || !row || !form) {
    return null;
  }

  // Belongs-to picker widget is edited on the FK column (Column Properties), not here.
  const isBelongsTo = row.nature !== 'physical' && row.association.kind === 'belongsTo';
  const kindHint = kindHintForRow(row);
  const widgetLabel = (widget: RelationFormWidget) => t(`dataStudio.formWidget.relation.${widget}`);
  const autoWidgetLabel = interpolateOperationsTemplate(t('dataStudio.props.widgetAuto'), {
    name: widgetLabel(defaultWidgetForKind(kindHint)),
  });
  // Selectable items = Sandbox → Relations catalog for this kind only (no cross-kind orphans).
  const widgetOptions = isBelongsTo ? [] : relationFormWidgetOptionsForKind(kindHint);
  const resolvedFormWidget = isBelongsTo
    ? form.formWidget
    : resolveRelationFormWidgetForKind(kindHint, form.formWidget);
  const selectedWidgetLabel = resolvedFormWidget ? widgetLabel(resolvedFormWidget) : autoWidgetLabel;
  // Same rule as `buildRelationsDatasheetRows` for a foreign key without a model relation.
  const physicalKind = row.nature === 'physical' && row.relation.fromTable === objectName
    ? 'belongsTo'
    : 'hasMany';
  const kindLabel = t(`dataStudio.relation.kind.${row.nature === 'physical' ? physicalKind : row.association.kind}`);
  const patch = (partial: Partial<EdgeModelModelerRelationStudioForm>) => {
    setForm((current) => (current ? { ...current, ...partial } : current));
  };

  const resolvedLabel = form.displayLabel.trim() || row.name;
  const associationAs = row.nature !== 'physical' ? row.association.as : null;
  const foreignKey = row.nature !== 'physical' ? row.association.foreignKey : null;
  const throughLines = row.nature !== 'physical' && row.association.kind === 'belongsToMany'
    ? [row.association.throughModelId, `${row.association.foreignKey} / ${row.association.otherKey}`]
    : null;

  const normalizedTargetFilter = normalizeRelationTargetFilter(form.targetFilter);
  const dimensionIsEmpty = form.cubeDimensionEnabled && cubeDimensionFromRelationForm(form) === null;

  const handleSave = () => {
    onSave({
      displayLabel: form.displayLabel.trim(),
      icon: form.icon.trim(),
      // Preserve column-owned widget for belongs-to; do not clear via this dialog.
      // Other kinds: persist only Sandbox → Relations options for this kind.
      formWidget: isBelongsTo
        ? initialValues.formWidget
        : resolveRelationFormWidgetForKind(kindHint, form.formWidget),
      targetFilter: isBelongsTo ? normalizedTargetFilter : initialValues.targetFilter,
      developerNotes: form.developerNotes,
      cubeDimensionEnabled: form.cubeDimensionEnabled,
      cubeIsTimeDimension: form.cubeIsTimeDimension,
      cubeHierarchyName: form.cubeHierarchyName,
      cubeHierarchyLevels: form.cubeHierarchyLevels,
      cubeAttributes: form.cubeAttributes,
      history: form.history,
    });
    onClose();
  };

  return (
    <>
      <FloatingPanelShell
        open={open}
        onClose={onClose}
        title={t('dataStudio.relationProps.title')}
        titleIcon={<Waypoints className="h-3.5 w-3.5 text-violet-600" />}
        bounds={PANEL_BOUNDS}
        defaultWidth={960}
        defaultHeight={820}
        initialPosition="center"
        dragFromHeaderOnly
        enableDrag
        enableResize
        enableMaximize
        shellClassName={PROPERTIES_PANEL_SHELL_CLASS}
        borderClassName={MODELER_PANEL_BORDER_RELATION_CLASS}
        headerClassName={MODELER_FLOATING_PANEL_HEADER_CLASS}
        titleClassName={MODELER_FLOATING_PANEL_TITLE_CLASS}
        headerBand={(
          <div className={MODELER_FLOATING_PANEL_HEADER_BAND_CLASS}>
            {form.icon.trim() ? (
              <NavigationIcon iconRef={form.icon} className="h-3.5 w-3.5 shrink-0 text-violet-600" />
            ) : null}
            <bdi dir="ltr" className={cn('min-w-0 truncate font-mono text-sm font-semibold', TEXT_STRONG_CLASS)}>
              {row.name}
            </bdi>
            <span className={cn('shrink-0 text-xs', TEXT_MUTED_CLASS)}>{kindLabel}</span>
          </div>
        )}
        footer={<PropertiesPanelFooter onCancel={onClose} onSave={handleSave} />}
      >
        <PropertiesPanelBody
          summary={(
            <>
              <PropertiesSummaryItem label={t('dataStudio.relationProps.name')} value={row.name} code />
              <PropertiesSummaryItem label={t('dataStudio.props.resolvedLabel')} value={resolvedLabel} />
              {!isBelongsTo ? (
                <PropertiesSummaryItem label={t('dataStudio.props.formWidget')} value={selectedWidgetLabel} />
              ) : (
                <PropertiesSummaryItem
                  label={t('dataStudio.relationProps.allowedRows')}
                  value={normalizedTargetFilter.length > 0
                    ? normalizedTargetFilter.map(formatRelationTargetFilterCondition)
                    : t('dataStudio.relationProps.allRows')}
                  code={normalizedTargetFilter.length > 0}
                />
              )}
              <PropertiesSummaryItem label={t('dataStudio.relation.kindLabel')} value={kindLabel} />
              <PropertiesSummaryItem
                label={t('dataStudio.relationProps.nature')}
                value={t(`dataStudio.relationProps.nature.${row.nature}`)}
              />
              <PropertiesSummaryItem
                label={t('dataStudio.relation.physical.from')}
                value={splitLines(row.fromLabel)}
                code
              />
              <PropertiesSummaryItem
                label={t('dataStudio.relation.physical.to')}
                value={splitLines(row.toLabel)}
                code
              />
              {row.cascadeLabel ? (
                <PropertiesSummaryItem
                  label={t('dataStudio.relation.physical.rules')}
                  value={splitLines(row.cascadeLabel)}
                  code
                />
              ) : null}
              {associationAs ? (
                <PropertiesSummaryItem label={t('dataStudio.relation.alias')} value={associationAs} code />
              ) : null}
              {foreignKey ? (
                <PropertiesSummaryItem label={t('dataStudio.relation.foreignKey')} value={foreignKey} code />
              ) : null}
              {throughLines ? (
                <PropertiesSummaryItem label={t('dataStudio.relation.throughModel')} value={throughLines} code />
              ) : null}
            </>
          )}
        >
          <div className="flex min-w-0 items-start gap-3">
            <FormField
              label={t('dataStudio.props.displayName')}
              hint={t('dataStudio.relationProps.displayNameHint')}
              className="min-w-0 flex-1"
            >
              <UiInput
                size="sm"
                aiAssist={false}
                className="block w-full min-w-0"
                value={form.displayLabel}
                onChange={(event) => patch({ displayLabel: event.target.value })}
                placeholder={row.name}
                ariaLabel={t('dataStudio.props.displayName')}
              />
            </FormField>
            <PropertiesIconField
              icon={form.icon}
              hint={t('dataStudio.relationProps.iconHint')}
              iconClassName="text-violet-600"
              onChoose={() => setIconPickerOpen(true)}
              onClear={() => patch({ icon: '' })}
            />
          </div>

          <div className={PROPERTIES_FIELD_GRID_CLASS}>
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
                rows={4}
              />
            </FormField>
            <FormHelpEndUserEditor
              helpKey={dataHelpRelationKey(objectName, row.key)}
              subjectLabel={row.name}
            />
          </div>

          {!isBelongsTo ? (
            <div className={PROPERTIES_FIELD_GRID_CLASS}>
              <FormField
                label={t('dataStudio.props.formWidget')}
                hint={t('dataStudio.relationProps.widgetHint')}
                className="min-w-0"
              >
                <UiSelect
                  size="sm"
                  className="block w-full min-w-0"
                  value={resolvedFormWidget || RELATION_FORM_WIDGET_AUTO_SELECT_VALUE}
                  onChange={(event) => {
                    const raw = event.target.value;
                    patch({
                      formWidget: raw === RELATION_FORM_WIDGET_AUTO_SELECT_VALUE
                        ? ''
                        : resolveRelationFormWidgetForKind(kindHint, raw as RelationFormWidget),
                    });
                  }}
                  ariaLabel={t('dataStudio.props.formWidget')}
                >
                  <option value={RELATION_FORM_WIDGET_AUTO_SELECT_VALUE}>{autoWidgetLabel}</option>
                  {widgetOptions.map((option) => (
                    <option key={option.value} value={option.value}>{widgetLabel(option.value)}</option>
                  ))}
                </UiSelect>
              </FormField>
            </div>
          ) : (
            <EdgeModelRelationTargetFilterEditor
              targetColumns={targetColumns}
              value={form.targetFilter}
              onChange={(targetFilter) => patch({ targetFilter })}
              divided
            />
          )}

          {row.nature !== 'physical' ? (
            <FormSection
              title={t('dataStudio.relationProps.dimension')}
              divided
              hint={t('dataStudio.relationProps.dimensionHint')}
            >
              <div className={PROPERTIES_FIELD_GRID_CLASS}>
                <UiCheckbox
                  size="sm"
                  className="sm:col-span-2"
                  checked={form.cubeDimensionEnabled}
                  onChange={(event) => patch({ cubeDimensionEnabled: event.target.checked })}
                >
                  {t('dataStudio.relationProps.dimensionCheck')}
                </UiCheckbox>
                <UiCheckbox
                  size="sm"
                  className="sm:col-span-2"
                  checked={form.cubeIsTimeDimension}
                  disabled={!form.cubeDimensionEnabled}
                  onChange={(event) => patch({ cubeIsTimeDimension: event.target.checked })}
                >
                  {t('dataStudio.relationProps.timeCheck')}
                </UiCheckbox>
                <FormField label={t('dataStudio.relationProps.hierarchyName')} className="min-w-0">
                  <UiInput
                    size="sm"
                    aiAssist={false}
                    className="block w-full min-w-0"
                    value={form.cubeHierarchyName}
                    disabled={!form.cubeDimensionEnabled}
                    onChange={(event) => patch({ cubeHierarchyName: event.target.value })}
                    ariaLabel={t('dataStudio.relationProps.hierarchyName')}
                    placeholder="Default"
                  />
                </FormField>
                <FormField
                  label={t('dataStudio.relationProps.hierarchyLevels')}
                  hint={t('dataStudio.relationProps.hierarchyLevelsHint')}
                  className="min-w-0"
                >
                  <UiInput
                    size="sm"
                    aiAssist={false}
                    autoDir={false}
                    dir="ltr"
                    className="block w-full min-w-0 font-mono"
                    value={form.cubeHierarchyLevels}
                    disabled={!form.cubeDimensionEnabled}
                    onChange={(event) => patch({ cubeHierarchyLevels: event.target.value })}
                    ariaLabel={t('dataStudio.relationProps.hierarchyLevels')}
                    placeholder="region, city"
                  />
                </FormField>
                <FormField
                  label={t('dataStudio.relationProps.attributes')}
                  hint={t('dataStudio.relationProps.attributesHint')}
                  className="min-w-0 sm:col-span-2"
                >
                  <UiInput
                    size="sm"
                    aiAssist={false}
                    autoDir={false}
                    dir="ltr"
                    className="block w-full min-w-0 font-mono"
                    value={form.cubeAttributes}
                    disabled={!form.cubeDimensionEnabled}
                    onChange={(event) => patch({ cubeAttributes: event.target.value })}
                    ariaLabel={t('dataStudio.relationProps.attributes')}
                    placeholder="code, iso"
                  />
                </FormField>
                {dimensionIsEmpty ? (
                  <p role="status" className="text-xs text-amber-700 sm:col-span-2">
                    {t('dataStudio.relationProps.dimensionEmpty')}
                  </p>
                ) : null}
              </div>
            </FormSection>
          ) : null}

          <AssociationHistoryFields value={form.history} onChange={(history) => patch({ history })} />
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
