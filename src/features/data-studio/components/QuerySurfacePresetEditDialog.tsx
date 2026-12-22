import React, { useEffect, useState } from 'react';
import { Check, ListFilter, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { QueryPresetDefinition } from '../../../shared/api/contracts/data-api';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  FormSection,
  ListFilterDialog,
  ListFilterToolbarControl,
  UiCheckbox,
  UiInput,
  UiSelect,
  useListFilter,
} from '../../../shared/ui';
import { isListWhereTreeActive } from '../../../shared/ui';
import {
  createEmptyWhereTree,
  DEFAULT_WHERE_OPERATORS,
  type WhereField,
  type WhereGroupNode,
} from '../../../shared/ui/where-builder/whereBuilderModel';
import { MODELER_CAPTION_CLASS } from '../../../shared/data-studio/modelerChipStyles';
import { DialogHeaderTitle } from './DialogParts';

const PRESET_ID_PATTERN = /^[a-z0-9._-]+$/;

const PRESET_APPLICATIONS: ReadonlyArray<QueryPresetDefinition['application']> = [
  'optional',
  'default-on',
  'mandatory',
];

const PRESET_VISIBILITIES: ReadonlyArray<QueryPresetDefinition['visibility']> = ['public', 'restricted'];

export const presetApplicationLabelKey = (value: QueryPresetDefinition['application']): string => ({
  optional: 'dataStudio.listAccess.preset.application.optional',
  'default-on': 'dataStudio.listAccess.preset.application.defaultOn',
  mandatory: 'dataStudio.listAccess.preset.application.mandatory',
}[value]);

export const presetVisibilityLabelKey = (value: QueryPresetDefinition['visibility']): string => (
  value === 'restricted'
    ? 'dataStudio.listAccess.preset.visibility.restricted'
    : 'dataStudio.listAccess.preset.visibility.public'
);

const slugifyPresetId = (label: string): string => {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'preset';
};

type QuerySurfacePresetEditDialogProps = {
  open: boolean;
  initial: QueryPresetDefinition | null;
  existingIds: readonly string[];
  whereFields: readonly WhereField[];
  onClose: () => void;
  onSave: (preset: QueryPresetDefinition) => void;
};

export const QuerySurfacePresetEditDialog: React.FC<QuerySurfacePresetEditDialogProps> = ({
  open,
  initial,
  existingIds,
  whereFields,
  onClose,
  onSave,
}) => {
  const t = useOptionalCultureT();
  const isNew = initial === null;
  const [id, setId] = useState('');
  const [label, setLabel] = useState('');
  const [labelKey, setLabelKey] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionKey, setDescriptionKey] = useState('');
  const [application, setApplication] = useState<QueryPresetDefinition['application']>('optional');
  const [visibility, setVisibility] = useState<QueryPresetDefinition['visibility']>('public');
  const [defaultSelected, setDefaultSelected] = useState(false);
  const [whereTree, setWhereTree] = useState<WhereGroupNode>(() => createEmptyWhereTree());

  useEffect(() => {
    if (!open) {
      return;
    }
    if (initial) {
      setId(initial.id);
      setLabel(initial.label);
      setLabelKey(initial.labelKey ?? '');
      setDescription(initial.description ?? '');
      setDescriptionKey(initial.descriptionKey ?? '');
      setApplication(initial.application);
      setVisibility(initial.visibility);
      setDefaultSelected(initial.defaultSelected === true);
      setWhereTree(initial.where as WhereGroupNode);
      return;
    }
    setId('');
    setLabel('');
    setLabelKey('');
    setDescription('');
    setDescriptionKey('');
    setApplication('optional');
    setVisibility('public');
    setDefaultSelected(false);
    setWhereTree(createEmptyWhereTree());
  }, [initial, open]);

  const listFilter = useListFilter({
    value: whereTree,
    fields: whereFields,
    operators: DEFAULT_WHERE_OPERATORS,
    onApply: setWhereTree,
  });

  const handleLabelBlur = () => {
    if (!isNew || id.trim()) {
      return;
    }
    const next = slugifyPresetId(label);
    if (!next) {
      return;
    }
    let candidate = next;
    let suffix = 2;
    while (existingIds.includes(candidate)) {
      candidate = `${next}-${suffix}`;
      suffix += 1;
    }
    setId(candidate);
  };

  const trimmedId = id.trim();
  const idTaken = isNew && existingIds.includes(trimmedId);
  const idErrorKey = trimmedId && !PRESET_ID_PATTERN.test(trimmedId)
    ? 'dataStudio.listAccess.preset.idRule'
    : (idTaken ? 'dataStudio.listAccess.preset.idUsed' : null);
  const hasCondition = isListWhereTreeActive(whereTree, DEFAULT_WHERE_OPERATORS);
  const canSave = label.trim().length > 0 && Boolean(trimmedId) && !idErrorKey && hasCondition;

  if (!open) {
    return null;
  }

  const handleApply = () => {
    if (!canSave) {
      return;
    }
    onSave({
      id: trimmedId,
      label: label.trim(),
      labelKey: labelKey.trim() || undefined,
      description: description.trim() || undefined,
      descriptionKey: descriptionKey.trim() || undefined,
      where: whereTree,
      application,
      visibility,
      defaultSelected: defaultSelected || undefined,
    });
    onClose();
  };

  const title = t(isNew ? 'dataStudio.listAccess.preset.addTitle' : 'dataStudio.listAccess.preset.editTitle');

  return (
    <>
      <CreateEditModalShell
        ariaLabel={title}
        onClose={onClose}
        onBackdropClick={onClose}
        closeOnEscape={!listFilter.filterOpen}
        title={<DialogHeaderTitle icon={ListFilter} title={title} />}
        size="2xl"
        footer={(
          <>
            <AppButton intent="cancel" size="sm" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
            <AppButton intent="primary" size="sm" disabled={!canSave} onClick={handleApply}>
              <Check className="h-3.5 w-3.5" />
              {t('actions.apply')}
            </AppButton>
          </>
        )}
      >
        <div className="flex flex-col gap-4">
          <p className={MODELER_CAPTION_CLASS}>{t('dataStudio.listAccess.preset.intro')}</p>
          <FormSection title={t('dataStudio.listAccess.preset.identity')}>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label={t('dataStudio.listAccess.preset.label')} required>
                  <UiInput
                    size="sm"
                    value={label}
                    ariaLabel={t('dataStudio.listAccess.preset.label')}
                    onChange={(event) => setLabel(event.target.value)}
                    onBlur={handleLabelBlur}
                    placeholder={t('dataStudio.listAccess.preset.labelPlaceholder')}
                  />
                </FormField>
                <FormField
                  label={t('dataStudio.listAccess.preset.id')}
                  required
                  hint={t('dataStudio.listAccess.preset.idHint')}
                  invalid={Boolean(idErrorKey)}
                  error={idErrorKey ? t(idErrorKey) : null}
                >
                  <UiInput
                    size="sm"
                    autoDir={false}
                    dir="ltr"
                    value={id}
                    ariaLabel={t('dataStudio.listAccess.preset.id')}
                    onChange={(event) => setId(event.target.value)}
                    disabled={!isNew}
                    placeholder="active-members"
                  />
                </FormField>
              </div>
              <FormField
                label={t('dataStudio.listAccess.preset.labelKey')}
                hint={t('dataStudio.listAccess.preset.labelKeyHint')}
              >
                <UiInput
                  size="sm"
                  autoDir={false}
                  dir="ltr"
                  value={labelKey}
                  ariaLabel={t('dataStudio.listAccess.preset.labelKey')}
                  onChange={(event) => setLabelKey(event.target.value)}
                  placeholder="package.members.preset.active"
                />
              </FormField>
              <FormField label={t('dataStudio.listAccess.preset.description')}>
                <UiInput
                  size="sm"
                  value={description}
                  ariaLabel={t('dataStudio.listAccess.preset.description')}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={t('dataStudio.listAccess.preset.descriptionPlaceholder')}
                />
              </FormField>
              <FormField
                label={t('dataStudio.listAccess.preset.descriptionKey')}
                hint={t('dataStudio.listAccess.preset.labelKeyHint')}
              >
                <UiInput
                  size="sm"
                  autoDir={false}
                  dir="ltr"
                  value={descriptionKey}
                  ariaLabel={t('dataStudio.listAccess.preset.descriptionKey')}
                  onChange={(event) => setDescriptionKey(event.target.value)}
                />
              </FormField>
            </div>
          </FormSection>
          <FormSection title={t('dataStudio.listAccess.preset.behavior')} divided>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label={t('dataStudio.listAccess.preset.application')}>
                  <UiSelect
                    size="sm"
                    value={application}
                    ariaLabel={t('dataStudio.listAccess.preset.application')}
                    onChange={(event) => {
                      setApplication(event.target.value as QueryPresetDefinition['application']);
                    }}
                  >
                    {PRESET_APPLICATIONS.map((value) => (
                      <option key={value} value={value}>{t(presetApplicationLabelKey(value))}</option>
                    ))}
                  </UiSelect>
                </FormField>
                <FormField label={t('dataStudio.listAccess.preset.visibility')}>
                  <UiSelect
                    size="sm"
                    value={visibility}
                    ariaLabel={t('dataStudio.listAccess.preset.visibility')}
                    onChange={(event) => {
                      setVisibility(event.target.value as QueryPresetDefinition['visibility']);
                    }}
                  >
                    {PRESET_VISIBILITIES.map((value) => (
                      <option key={value} value={value}>{t(presetVisibilityLabelKey(value))}</option>
                    ))}
                  </UiSelect>
                </FormField>
              </div>
              <UiCheckbox
                size="sm"
                checked={defaultSelected}
                onChange={(event) => setDefaultSelected(event.target.checked)}
              >
                {t('dataStudio.listAccess.preset.defaultSelected')}
              </UiCheckbox>
            </div>
          </FormSection>
          <FormSection title={t('dataStudio.listAccess.preset.filter')} divided>
            <div className="flex flex-wrap items-center gap-3">
              <ListFilterToolbarControl
                filterButtonProps={listFilter.filterButtonProps}
                separatorBefore={false}
                visibility="always"
              />
              {!hasCondition ? (
                <p className={MODELER_CAPTION_CLASS}>{t('dataStudio.listAccess.preset.needCondition')}</p>
              ) : null}
            </div>
          </FormSection>
        </div>
      </CreateEditModalShell>
      <ListFilterDialog {...listFilter.filterDialogProps} />
    </>
  );
};
