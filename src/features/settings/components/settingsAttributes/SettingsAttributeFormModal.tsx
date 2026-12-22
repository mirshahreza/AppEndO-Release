import React from 'react';
import { Plus, Save, Tags } from 'lucide-react';
import {
  UiCheckboxChoice,
  UiInput,
  UiRadioChoiceGroup,
  UiSelect,
  UiTreeSelect,
  type UiTreeSelectNode,
} from '../../../../shared/ui';
import { useCultureT, useOptionalCulture } from '../../../../core/culture/CultureContext';
import {
  fetchBaseInfoAncestorPath,
  fetchBaseInfoChildren,
  formatBaseInfoTreeLabel,
  useBaseInfoChildrenQuery,
} from '../../../../shared/api/queries/base-info';
import type { BaseInfoRow } from '../../../../shared/api/contracts/base-info/types';
import { BORDER_SUBTLE_CLASS } from '../../../../shared/ui/neutralTones';
import { CreateEditModalShell } from '../../../../shared/ui';
import type { SettingsAttributeFormState } from './types';
import type { AttributeScope } from '../../../../shared/api/contracts/attributes/types';
import { sanitizeAttributeKeyInput } from './utils';
import { cn } from '../../../../lib/utils';
import {
  attributeFormText,
  getAttributeDataTypeOptions,
} from '../../settingsAttributesI18n';
import { getUserEditPolicyOptions } from '../../settingsLabelsI18n';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_GRID_GAP_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SETTINGS_SUBSECTION_LABEL_CLASS,
  SettingsField,
} from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';

const mapBaseInfoRowToTreeNode = (row: BaseInfoRow): UiTreeSelectNode => ({
  id: row.id,
  label: formatBaseInfoTreeLabel(row),
  hasChildren: Boolean(row.has_children),
});

const mergeTreeChildren = (
  nodes: UiTreeSelectNode[],
  parentId: string,
  children: UiTreeSelectNode[],
): UiTreeSelectNode[] => nodes.map((node) => {
  if (node.id === parentId) {
    return {
      ...node,
      children,
      hasChildren: children.length > 0 || node.hasChildren,
    };
  }
  if (!node.children?.length) return node;
  return {
    ...node,
    children: mergeTreeChildren(node.children, parentId, children),
  };
});

const findTreeNode = (nodes: UiTreeSelectNode[], id: string): UiTreeSelectNode | null => {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children?.length) {
      const found = findTreeNode(node.children, id);
      if (found) return found;
    }
  }
  return null;
};

const EMPTY_BASE_INFO_ROWS: BaseInfoRow[] = [];

type SettingsAttributeFormFieldsProps = {
  form: SettingsAttributeFormState;
  onFormChange: (form: SettingsAttributeFormState) => void;
  disableKey?: boolean;
  isEdit?: boolean;
  scope: AttributeScope;
  showValidation?: boolean;
  rootsQuery: ReturnType<typeof useBaseInfoChildrenQuery>;
  lang: string;
};

const SettingsAttributeFormFields: React.FC<SettingsAttributeFormFieldsProps> = ({
  form,
  onFormChange,
  disableKey = false,
  isEdit = false,
  scope,
  showValidation = false,
  rootsQuery,
  lang,
}) => {
  const t = useCultureT();
  const userEditPolicyOptions = React.useMemo(() => getUserEditPolicyOptions(t), [t]);
  const dataTypeOptions = React.useMemo(() => getAttributeDataTypeOptions(t), [t]);
  const rootOptions = rootsQuery.data ?? EMPTY_BASE_INFO_ROWS;
  const [hydratedTreeItems, setHydratedTreeItems] = React.useState<UiTreeSelectNode[] | null>(null);
  const [resolvedPath, setResolvedPath] = React.useState<{ id: string; label: string } | null>(null);
  const [expandedPathIds, setExpandedPathIds] = React.useState<string[]>([]);
  const rootTreeItems = React.useMemo(
    () => rootOptions.map(mapBaseInfoRowToTreeNode),
    [rootOptions],
  );
  const baseInfoTreeItems = hydratedTreeItems ?? rootTreeItems;
  const valuePathLabel = resolvedPath?.id === form.baseInfoRootId.trim()
    ? resolvedPath.label
    : '';
  const loadBaseInfoChildren = React.useCallback(async (nodeId: string): Promise<UiTreeSelectNode[]> => {
    const rows = await fetchBaseInfoChildren({ lang, root: '', parentId: nodeId });
    return rows.map(mapBaseInfoRowToTreeNode);
  }, [lang]);

  React.useEffect(() => {
    const selectedId = form.baseInfoRootId.trim();
    if (!selectedId) {
      setHydratedTreeItems((current) => (current === null ? current : null));
      setResolvedPath((current) => (current === null ? current : null));
      setExpandedPathIds((current) => (current.length === 0 ? current : []));
      return undefined;
    }
    if (rootsQuery.isLoading) return undefined;

    let cancelled = false;

    const hydrateSelectedPath = async () => {
      if (findTreeNode(rootTreeItems, selectedId)) {
        if (!cancelled) {
          setHydratedTreeItems(null);
          setResolvedPath(null);
          setExpandedPathIds([]);
        }
        return;
      }

      try {
        const ancestors = await fetchBaseInfoAncestorPath(selectedId);
        if (cancelled || ancestors.length === 0) return;

        const label = ancestors.map((node) => formatBaseInfoTreeLabel(node)).join(' / ');
        setResolvedPath({ id: selectedId, label });

        let tree = rootTreeItems;
        const expandIds: string[] = [];
        for (let index = 0; index < ancestors.length - 1; index += 1) {
          const parent = ancestors[index];
          expandIds.push(parent.id);
          if (findTreeNode(tree, parent.id)) {
            const children = await fetchBaseInfoChildren({
              lang,
              root: '',
              parentId: parent.id,
            });
            tree = mergeTreeChildren(tree, parent.id, children.map(mapBaseInfoRowToTreeNode));
          }
        }

        if (!cancelled) {
          setHydratedTreeItems(tree);
          setExpandedPathIds(expandIds);
        }
      } catch {
        if (!cancelled) {
          setResolvedPath({ id: selectedId, label: selectedId });
          setHydratedTreeItems(null);
          setExpandedPathIds([]);
        }
      }
    };

    void hydrateSelectedPath();
    return () => {
      cancelled = true;
    };
  }, [form.baseInfoRootId, lang, rootTreeItems, rootsQuery.isLoading]);

  const isBaseInfoSource = form.sourceType === 'BASE_INFO';
  const isCustomSource = form.sourceType === 'CUSTOM';
  const isMultiCardinality = form.cardinality === 'multi';
  const keyMissing = !disableKey && !form.key.trim();
  const rootMissing = isBaseInfoSource && !form.baseInfoRootId.trim();

  return (
    <div className={cn('grid grid-cols-1 lg:grid-cols-[1fr_auto]', SETTINGS_FORM_GRID_GAP_CLASS)}>
      <div className={cn('min-w-0', SETTINGS_FORM_GROUP_BODY_STACK_CLASS)}>
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <div className={cn('grid grid-cols-1 sm:grid-cols-2', SETTINGS_FORM_GRID_GAP_CLASS)}>
          <SettingsField label={`${attributeFormText('key', t)} *`} labelBand={false}>
            <UiInput
              dir="ltr"
              size="sm"
              autoDir={false}
              value={form.key}
              disabled={disableKey}
              onChange={(e) => onFormChange({ ...form, key: sanitizeAttributeKeyInput(e.target.value) })}
              placeholder={attributeFormText('keyPlaceholder', t)}
              className={cn(SETTINGS_CONTROL_CLASS, 'font-mono')}
              isInvalid={showValidation && keyMissing}
              errorMessage={showValidation && keyMissing ? t('settings.attributes.keyRequired') : undefined}
            />
          </SettingsField>
          <SettingsField label={attributeFormText('label', t)} labelBand={false}>
            <UiInput size="sm" className={SETTINGS_CONTROL_CLASS} value={form.label} onChange={(e) => onFormChange({ ...form, label: e.target.value })} />
          </SettingsField>
        </div>
      </div>

      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className={cn('shrink-0', SETTINGS_SUBSECTION_LABEL_CLASS)}>
            {attributeFormText('sourceType', t)}{isEdit ? '' : ' *'}
          </span>
          <UiRadioChoiceGroup
            name="settings-attribute-source-type"
            value={form.sourceType}
            orientation="horizontal"
            disabled={isEdit}
            className="!w-auto gap-x-3 [&>*]:!w-auto"
            ariaLabel={`${attributeFormText('sourceType', t)}${isEdit ? '' : ' *'}`}
            onChange={(value) => {
              if (isEdit) return;
              if (value !== 'BASE_INFO' && value !== 'CUSTOM') return;
              const sourceType = value;
              onFormChange({
                ...form,
                sourceType,
                ...(sourceType === 'CUSTOM'
                  ? { cardinality: 'single', minSelections: '', maxSelections: '' }
                  : {}),
              });
            }}
            options={[
              { value: 'BASE_INFO', label: attributeFormText('sourceType.baseInfo', t) },
              { value: 'CUSTOM', label: attributeFormText('sourceType.custom', t) },
            ]}
          />
        </div>

        <div className="flex flex-col gap-[2px]">
          <label className={SETTINGS_SUBSECTION_LABEL_CLASS}>
            {attributeFormText('baseInfoRoot', t)}{isBaseInfoSource ? ' *' : ''}
          </label>
          <UiTreeSelect
            size="sm"
            value={form.baseInfoRootId}
            valueLabel={valuePathLabel}
            items={baseInfoTreeItems}
            defaultExpandedIds={expandedPathIds}
            onLoadChildren={loadBaseInfoChildren}
            isDisabled={!isBaseInfoSource}
            isLoading={rootsQuery.isLoading}
            isInvalid={showValidation && rootMissing}
            errorMessage={showValidation && rootMissing ? t('settings.attributes.baseInfoRootRequired') : undefined}
            placeholder={attributeFormText('selectRoot', t)}
            ariaLabel={`${attributeFormText('baseInfoRoot', t)}${isBaseInfoSource ? ' *' : ''}`}
            onChange={(value) => onFormChange({ ...form, baseInfoRootId: value })}
          />
        </div>
      </div>

      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <div className={cn('grid grid-cols-1 sm:grid-cols-2', SETTINGS_FORM_GRID_GAP_CLASS)}>
          <SettingsField label={`${attributeFormText('dataType', t)}${isCustomSource ? ' *' : ''}`} labelBand={false}>
            <UiSelect
              size="sm"
              value={form.dataType}
              disabled={!isCustomSource}
              onChange={(e) => onFormChange({
                ...form,
                dataType: e.target.value as SettingsAttributeFormState['dataType'],
              })}
            >
              {dataTypeOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </UiSelect>
          </SettingsField>

          <SettingsField label={`${attributeFormText('cardinality', t)} *`} labelBand={false}>
            <UiSelect
              size="sm"
              value={isCustomSource ? 'single' : form.cardinality}
              disabled={isCustomSource}
              onChange={(e) => onFormChange({
                ...form,
                cardinality: e.target.value as SettingsAttributeFormState['cardinality'],
              })}
            >
              <option value="single">{attributeFormText('cardinality.single', t)}</option>
              <option value="multi">{attributeFormText('cardinality.multi', t)}</option>
            </UiSelect>
          </SettingsField>

          <SettingsField label={attributeFormText('minSelections', t)} labelBand={false}>
            <UiInput
              size="sm"
              value={isCustomSource ? '' : form.minSelections}
              disabled={isCustomSource || !isMultiCardinality}
              onChange={(e) => onFormChange({ ...form, minSelections: e.target.value })}
              placeholder={attributeFormText('optionalPlaceholder', t)}
            />
          </SettingsField>

          <SettingsField label={attributeFormText('maxSelections', t)} labelBand={false}>
            <UiInput
              size="sm"
              value={isCustomSource ? '' : form.maxSelections}
              disabled={isCustomSource || !isMultiCardinality}
              onChange={(e) => onFormChange({ ...form, maxSelections: e.target.value })}
              placeholder={attributeFormText('optionalPlaceholder', t)}
            />
          </SettingsField>
        </div>
      </div>
      </div>

      <div className={cn('shrink-0 border-t pt-2 lg:w-52 lg:border-s lg:border-t-0 lg:ps-4 lg:pt-0', BORDER_SUBTLE_CLASS)}>
        <div className="flex flex-col">
          <div className="pt-2 pb-1">
            <UiCheckboxChoice
              checked={form.isActive}
              onChange={(checked) => onFormChange({ ...form, isActive: checked })}
            >
              {attributeFormText('active', t)}
            </UiCheckboxChoice>
          </div>

          <div className="-mt-[3px] pt-0 pb-2">
            <UiCheckboxChoice
              checked={form.isRequired}
              onChange={(checked) => onFormChange({ ...form, isRequired: checked })}
            >
              {attributeFormText('required', t)}
            </UiCheckboxChoice>
          </div>

          {scope === 'USER' ? (
            <div className="flex flex-col gap-[2px] py-2">
              <span className={SETTINGS_SUBSECTION_LABEL_CLASS}>{attributeFormText('userEditPolicy', t)}</span>
              <UiRadioChoiceGroup
                name="settings-attribute-user-edit-policy"
                value={form.userEditPolicy}
                onChange={(value) => {
                  if (value !== 'NONE' && value !== 'WHEN_EMPTY' && value !== 'ALWAYS') return;
                  onFormChange({
                    ...form,
                    userEditPolicy: value,
                    userEditable: value !== 'NONE',
                  });
                }}
                className="mt-[2px]"
                ariaLabel={attributeFormText('userEditPolicy', t)}
                options={userEditPolicyOptions.map((option) => ({
                  value: option.value,
                  label: option.label,
                }))}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

type SettingsAttributeFormModalProps = {
  open: boolean;
  title: string;
  submitLabel: string;
  form: SettingsAttributeFormState;
  onFormChange: (form: SettingsAttributeFormState) => void;
  formError: string | null;
  isSaving: boolean;
  disableKey?: boolean;
  isEdit?: boolean;
  scope: AttributeScope;
  onClose: () => void;
  onSubmit: () => void;
};

export const SettingsAttributeFormModal: React.FC<SettingsAttributeFormModalProps> = ({
  open,
  title,
  submitLabel,
  form,
  onFormChange,
  formError,
  isSaving,
  disableKey = false,
  isEdit = false,
  scope,
  onClose,
  onSubmit,
}) => {
  const t = useCultureT();
  const lang = useOptionalCulture()?.cultureId ?? 'us';
  const rootsQuery = useBaseInfoChildrenQuery({ lang, root: '' }, open);
  if (!open) return null;

  // Without the Base Info list no root can be picked or checked, so saving waits for it.
  const rootsUnavailable = form.sourceType === 'BASE_INFO' && Boolean(rootsQuery.isError);

  return (
    <CreateEditModalShell
      size="4xl"
      title={<SettingsDialogTitle icon={<Tags className="h-4 w-4 text-cyan-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(isSaving, onClose)}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={onSubmit}
            isBusy={isSaving}
            disabled={rootsUnavailable || (form.sourceType === 'BASE_INFO' && rootsQuery.isLoading)}
            icon={isEdit
              ? <Save className="h-3.5 w-3.5" aria-hidden />
              : <Plus className="h-3.5 w-3.5" aria-hidden />}
            label={submitLabel}
          />
        </>
      )}
    >
      <div className="mb-3 empty:hidden">
        <SettingsDialogError message={formError ?? (rootsUnavailable ? t('settings.attributes.rootsLoadFailed') : null)} />
      </div>
      <SettingsAttributeFormFields
        form={form}
        onFormChange={onFormChange}
        disableKey={disableKey}
        isEdit={isEdit}
        scope={scope}
        showValidation={Boolean(formError)}
        rootsQuery={rootsQuery}
        lang={lang}
      />
    </CreateEditModalShell>
  );
};
