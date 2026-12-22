import React, { useEffect, useState } from 'react';
import { ImageIcon, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import { formatNavigationIconRefLabel } from '../../../shared/lib/navigationIcons/navigationIconRef';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  UiCheckbox,
  UiInput,
  UiSelect,
} from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { NAV_DEFAULT_ICON_COLOR } from '../../../shared/platform-navigations/navigationConstants';
import { NavigationTailwindColorPicker } from '../../../shared/platform-navigations/NavigationTailwindColorPicker';
import { NAVIGATION_GROUPED_FIELD_SHELL_CLASS } from '../../../shared/platform-navigations/NavigationGroupedField';
import { resolveNavColor } from '../../../shared/platform-navigations/navigationTailwindColorOptions';
import { NavigationIconPickerDialog } from '../../../shared/ui/NavigationIconPickerDialog';
import type { CubeDerivedMeasureDef } from '../../../shared/api/contracts/data-api';
import type { EdgeModelModelerModel } from '../hooks/useEdgeModelModeler';
import { DialogHeaderTitle } from './DialogParts';
import {
  ModelHistoryFields,
  emptyModelHistoryForm,
  modelHistoryFromMeta,
  pruneModelHistory,
  type ModelHistoryForm,
} from './EdgeModelHistoryFields';

const DERIVED_OPERATION_KEYS: Array<{ value: CubeDerivedMeasureDef['operation']; labelKey: string }> = [
  { value: 'ratio', labelKey: 'dataStudio.generalEdit.derived.ratio' },
  { value: 'difference', labelKey: 'dataStudio.generalEdit.derived.difference' },
  { value: 'percentDiff', labelKey: 'dataStudio.generalEdit.derived.percentDiff' },
];

const FIELD_CLASS = 'w-full min-w-0';
const CONTROL_CLASS = 'block w-full min-w-0';
const BODY_STRETCH_CLASS =
  'w-full min-w-0 [&_[data-slot=input]]:!w-full [&_[data-slot=input-wrapper]]:!w-full [&_[data-slot=textarea]]:!w-full';

type GeneralEditForm = {
  title: string;
  icon: string;
  color: string;
  readOnly: boolean;
  tagsText: string;
  cubeDerivedMeasures: CubeDerivedMeasureDef[];
  history: ModelHistoryForm;
};

type EdgeModelModelerGeneralEditDialogProps = {
  open: boolean;
  onClose: () => void;
  modeler: EdgeModelModelerModel;
};

export const EdgeModelModelerGeneralEditDialog: React.FC<EdgeModelModelerGeneralEditDialogProps> = ({
  open,
  onClose,
  modeler,
}) => {
  const t = useOptionalCultureT();
  const [form, setForm] = useState<GeneralEditForm | null>(null);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setForm(null);
      setIconPickerOpen(false);
      return;
    }
    if (!modeler.draft) {
      return;
    }
    setForm((current) => current ?? {
      title: modeler.draft!.title,
      icon: modeler.draft!.icon,
      color: modeler.draft!.color,
      readOnly: modeler.draft!.readOnly,
      tagsText: modeler.draft!.studio.tagsText,
      cubeDerivedMeasures: modeler.draft!.studio.cubeDerivedMeasures ?? [],
      history: modelHistoryFromMeta(modeler.draft!.studio.history) ?? emptyModelHistoryForm(),
    });
  }, [modeler.draft, open]);

  if (!open || !modeler.model || !modeler.draft || !form) {
    return null;
  }

  const { model } = modeler;
  const objectLabel = modeler.draft.title || model.objectName;
  const iconLabel = form.icon.trim()
    ? formatNavigationIconRefLabel(form.icon)
    : t('dataStudio.modeler.general.noIcon');
  const iconColor = resolveNavColor(form.color, NAV_DEFAULT_ICON_COLOR);

  const handleSave = () => {
    modeler.updateLabels({
      title: form.title,
      icon: form.icon.trim(),
      color: form.color.trim(),
    });
    modeler.setReadOnly(form.readOnly);
    modeler.updateStudioTagsText(form.tagsText);
    modeler.updateCubeDerivedMeasures(form.cubeDerivedMeasures);
    modeler.updateModelHistory(pruneModelHistory(form.history));
    onClose();
  };

  const title = t('dataStudio.modeler.general.edit');

  return (
    <>
      <CreateEditModalShell
        size="lg"
        ariaLabel={title}
        title={<DialogHeaderTitle icon={Pencil} title={title} />}
        subtitle={<bdi>{objectLabel}</bdi>}
        metaBand={(
          <UiCheckbox
            size="sm"
            checked={form.readOnly}
            disabled={model.objectType === 'VIEW'}
            onChange={(event) => setForm((current) => (
              current ? { ...current, readOnly: event.target.checked } : current
            ))}
          >
            {t('dataStudio.generalEdit.readOnly')}
          </UiCheckbox>
        )}
        metaBandTone="elevated"
        metaBandClassName="!py-2.5"
        onClose={onClose}
        onBackdropClick={onClose}
        closeOnEscape={!iconPickerOpen}
        bodyClassName={BODY_STRETCH_CLASS}
        footer={(
          <>
            <AppButton intent="cancel" size="sm" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
            <AppButton intent="primary" size="sm" onClick={handleSave}>
              <Save className="h-3.5 w-3.5" />
              {t('actions.save')}
            </AppButton>
          </>
        )}
      >
        <div className={`flex flex-col gap-3 ${BODY_STRETCH_CLASS}`}>
          <FormField label={t('dataStudio.modeler.general.titleLabel')} className={FIELD_CLASS}>
            <UiInput
              size="sm"
              aiAssist={false}
              className={CONTROL_CLASS}
              value={form.title}
              onChange={(event) => setForm((current) => (
                current ? { ...current, title: event.target.value } : current
              ))}
              ariaLabel={t('dataStudio.modeler.general.titleLabel')}
            />
          </FormField>
          <FormField
            label={t('dataStudio.modeler.general.icon')}
            hint={t('dataStudio.generalEdit.iconHint')}
            className={FIELD_CLASS}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn(
                'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border',
                BORDER_DEFAULT_CLASS,
                iconColor,
              )}
              >
                {form.icon.trim() ? (
                  <NavigationIcon iconRef={form.icon} className="h-4 w-4" />
                ) : (
                  <ImageIcon className="h-4 w-4 opacity-50" aria-hidden="true" />
                )}
              </span>
              <div className={cn(NAVIGATION_GROUPED_FIELD_SHELL_CLASS, 'w-auto shrink-0')}>
                <NavigationTailwindColorPicker
                  value={iconColor}
                  defaultColor={NAV_DEFAULT_ICON_COLOR}
                  ariaLabel={t('dataStudio.generalEdit.iconColor')}
                  onChange={(nextValue) => setForm((current) => (
                    current ? { ...current, color: nextValue ?? '' } : current
                  ))}
                />
              </div>
              <AppButton
                type="button"
                size="sm"
                intent="secondary"
                className="flex min-w-0 flex-1 justify-start leading-none"
                aria-label={t('dataStudio.generalEdit.chooseIcon')}
                onClick={() => setIconPickerOpen(true)}
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <bdi className="truncate text-xs leading-none">{iconLabel}</bdi>
              </AppButton>
              {form.icon.trim() ? (
                <AppButton
                  type="button"
                  size="sm"
                  intent="secondary"
                  aria-label={t('dataStudio.generalEdit.clearIcon')}
                  onClick={() => setForm((current) => (
                    current ? { ...current, icon: '' } : current
                  ))}
                >
                  <X className="h-3.5 w-3.5" />
                  {t('dataStudio.generalEdit.clear')}
                </AppButton>
              ) : null}
            </div>
          </FormField>
          <FormField
            label={t('dataStudio.modeler.general.studioTags')}
            hint={t('dataStudio.generalEdit.tagsHint')}
            className={FIELD_CLASS}
          >
            <UiInput
              size="sm"
              aiAssist={false}
              className={CONTROL_CLASS}
              value={form.tagsText}
              onChange={(event) => setForm((current) => (
                current ? { ...current, tagsText: event.target.value } : current
              ))}
              ariaLabel={t('dataStudio.modeler.general.studioTags')}
              placeholder={t('dataStudio.generalEdit.tagsPlaceholder')}
            />
          </FormField>
          <ModelHistoryFields
            value={form.history}
            onChange={(history) => setForm((current) => (
              current ? { ...current, history } : current
            ))}
          />
          <FormField
            label={t('dataStudio.generalEdit.derived.title')}
            hint={t('dataStudio.generalEdit.derived.hint')}
            className={FIELD_CLASS}
          >
            {(() => {
              const measureNames = Object.keys(modeler.draft.studio.columnCubeMeasures ?? {});
              const canAdd = measureNames.length >= 2;
              return (
                <div className="flex flex-col gap-2">
                  {form.cubeDerivedMeasures.map((item, index) => (
                    <div
                      key={index}
                      className={cn(
                        'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2',
                        index > 0 && 'border-t pt-2',
                        BORDER_DEFAULT_CLASS,
                      )}
                    >
                      <div className="col-span-3 flex min-w-0 gap-2">
                        <div className="min-w-0 flex-1">
                          <UiInput
                            size="sm"
                            autoDir={false}
                            dir="ltr"
                            className="block w-full min-w-0"
                            aiAssist={false}
                            value={item.name}
                            onChange={(event) => setForm((current) => {
                              if (!current) return current;
                              const next = [...current.cubeDerivedMeasures];
                              next[index] = { ...item, name: event.target.value };
                              return { ...current, cubeDerivedMeasures: next };
                            })}
                            ariaLabel={t('dataStudio.generalEdit.derived.name')}
                            placeholder="margin"
                          />
                        </div>
                        <div className="w-32 shrink-0">
                          <UiSelect
                            size="sm"
                            className="block w-full min-w-0"
                            value={item.operation}
                            onChange={(event) => setForm((current) => {
                              if (!current) return current;
                              const next = [...current.cubeDerivedMeasures];
                              next[index] = {
                                ...item,
                                operation: event.target.value as CubeDerivedMeasureDef['operation'],
                              };
                              return { ...current, cubeDerivedMeasures: next };
                            })}
                            ariaLabel={t('dataStudio.generalEdit.derived.operation')}
                          >
                            {DERIVED_OPERATION_KEYS.map((option) => (
                              <option key={option.value} value={option.value}>{t(option.labelKey)}</option>
                            ))}
                          </UiSelect>
                        </div>
                      </div>
                      <UiSelect
                        size="sm"
                        className="block w-full min-w-0"
                        value={item.numerator}
                        onChange={(event) => setForm((current) => {
                          if (!current) return current;
                          const next = [...current.cubeDerivedMeasures];
                          next[index] = { ...item, numerator: event.target.value };
                          return { ...current, cubeDerivedMeasures: next };
                        })}
                        ariaLabel={t('dataStudio.generalEdit.derived.first')}
                      >
                        {measureNames.map((name) => (
                          <option key={`num-${name}`} value={name}>{name}</option>
                        ))}
                      </UiSelect>
                      <UiSelect
                        size="sm"
                        className="block w-full min-w-0"
                        value={item.denominator}
                        onChange={(event) => setForm((current) => {
                          if (!current) return current;
                          const next = [...current.cubeDerivedMeasures];
                          next[index] = { ...item, denominator: event.target.value };
                          return { ...current, cubeDerivedMeasures: next };
                        })}
                        ariaLabel={t('dataStudio.generalEdit.derived.second')}
                      >
                        {measureNames.map((name) => (
                          <option key={`den-${name}`} value={name}>{name}</option>
                        ))}
                      </UiSelect>
                      <AppButton
                        type="button"
                        size="sm"
                        intent="secondary"
                        className="justify-self-end"
                        aria-label={t('dataStudio.generalEdit.derived.remove')}
                        title={t('dataStudio.generalEdit.derived.remove')}
                        onClick={() => setForm((current) => (
                          current
                            ? {
                              ...current,
                              cubeDerivedMeasures: current.cubeDerivedMeasures.filter((_, itemIndex) => itemIndex !== index),
                            }
                            : current
                        ))}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                      </AppButton>
                    </div>
                  ))}
                  <AppButton
                    type="button"
                    size="sm"
                    intent="secondary"
                    disabled={!canAdd}
                    onClick={() => setForm((current) => {
                      if (!current || !canAdd) return current;
                      return {
                        ...current,
                        cubeDerivedMeasures: [
                          ...current.cubeDerivedMeasures,
                          {
                            name: 'ratio',
                            operation: 'ratio',
                            numerator: measureNames[0]!,
                            denominator: measureNames[1]!,
                          },
                        ],
                      };
                    })}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t('dataStudio.generalEdit.derived.add')}
                  </AppButton>
                  {!canAdd ? (
                    <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('dataStudio.generalEdit.derived.needTwo')}</p>
                  ) : null}
                </div>
              );
            })()}
          </FormField>
        </div>
      </CreateEditModalShell>

      <NavigationIconPickerDialog
        open={iconPickerOpen}
        selectedIcon={form.icon.trim() || undefined}
        onClose={() => setIconPickerOpen(false)}
        onSelect={(iconRef) => {
          setForm((current) => (current ? { ...current, icon: iconRef } : current));
          setIconPickerOpen(false);
        }}
      />
    </>
  );
};
