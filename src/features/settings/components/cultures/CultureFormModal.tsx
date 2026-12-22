import React, { useEffect, useMemo } from 'react';
import { Languages, Plus, Save } from 'lucide-react';
import type { PlatformCulturePack } from '../../../../shared/api/contracts/platform/cultures';
import { loadCultureFonts } from '../../../../core/culture/cultureFontLoader';
import { isWebFontId } from '../../../../core/culture/platformWebFontRegistry';
import { CreateEditModalShell, UiAutocomplete, UiSelect } from '../../../../shared/ui';
import { TEXT_DEFAULT_CLASS } from '../../../../shared/ui/neutralTones';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { cn } from '../../../../lib/utils';
import { SETTINGS_FORM_GROUP_BODY_STACK_CLASS, SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS, SETTINGS_CONTROL_CLASS, SETTINGS_SUBSECTION_LABEL_CLASS, SettingsLabelInfoRow } from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogNotLoaded,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  isolateText,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';
import {
  applyDerivedCulturePack,
  CULTURE_CALENDAR_OPTIONS,
  CULTURE_DIRECTION_OPTIONS,
  deriveTranslationBundleId,
  resolveCultureDisplayLabel,
  resolveCultureFontOptions,
  resolveCultureTimezoneOptions,
  resolveDefaultCultureFontId,
} from './constants';
import { toDesignerAutocompleteTimezoneItems } from '../../../../shared/lib/ianaTimezoneOptions';
import { buildCultureLocaleOptions, toDesignerAutocompleteLocaleItems } from '../../../../shared/lib/cldrLocaleOptions';
import type { CultureFormMode } from './useCulturesSection';

type Props = {
  open: boolean;
  mode: CultureFormMode;
  form: PlatformCulturePack;
  formError: string | null;
  isSaving: boolean;
  /** False until the saved cultures arrive: saving then would replace the whole list. */
  settingsReady: boolean;
  existingPackIds: string[];
  onClose: () => void;
  onChange: (next: PlatformCulturePack) => void;
  onApply: () => void;
};

const fieldClass = 'flex flex-col gap-[2px]';

/** The form hooks run only while the dialog is open, so they live in their own component. */
export const CultureFormModal: React.FC<Props> = ({ open, ...props }) => (
  open ? <CultureFormDialog {...props} /> : null
);

const CultureFormDialog: React.FC<Omit<Props, 'open'>> = ({
  mode,
  form,
  formError,
  isSaving,
  settingsReady,
  existingPackIds,
  onClose,
  onChange,
  onApply,
}) => {
  const t = useSettingsFormT();
  const translationBundleId = deriveTranslationBundleId(form.id, form.locale);
  const reservedIds = mode === 'create'
    ? existingPackIds
    : existingPackIds.filter((id) => id !== form.id.trim());

  const applyDerived = (next: PlatformCulturePack) => {
    onChange(applyDerivedCulturePack(next, {
      preserveId: mode === 'edit' ? form.id.trim() : undefined,
      existingIds: reservedIds,
    }));
  };

  const update = <K extends keyof PlatformCulturePack>(key: K, value: PlatformCulturePack[K]) => {
    applyDerived({ ...form, [key]: value });
  };

  const fontOptions = useMemo(
    () => resolveCultureFontOptions(translationBundleId),
    [translationBundleId],
  );

  const selectedFontId = resolveDefaultCultureFontId(translationBundleId, form.typography);
  const selectedFont = fontOptions.find((font) => font.id === selectedFontId);

  useEffect(() => {
    if (!selectedFont) {
      return;
    }

    void loadCultureFonts({
      defaultFontId: selectedFont.id,
      fonts: [selectedFont],
    });
  }, [selectedFont]);
  const timezoneItems = useMemo(
    () => toDesignerAutocompleteTimezoneItems(resolveCultureTimezoneOptions(form.defaultTimezone).map((option) => (
      option.value ? option : { ...option, label: t('settings.cultures.form.timezoneNotSet') }
    ))),
    [form.defaultTimezone, t],
  );
  const localeItems = useMemo(
    () => toDesignerAutocompleteLocaleItems(buildCultureLocaleOptions(form.locale)),
    [form.locale],
  );

  const updateDefaultFont = (fontId: string) => {
    applyDerived({
      ...form,
      typography: {
        defaultFontId: fontId,
        fonts: fontOptions,
      },
    });
  };

  const displayLabel = resolveCultureDisplayLabel(form);
  const title = mode === 'create'
    ? t('settings.cultures.form.createTitle')
    : t('settings.cultures.editNamed', { name: isolateText(displayLabel || form.id) });

  return (
    <CreateEditModalShell
      size="2xl"
      title={<SettingsDialogTitle icon={<Languages className="h-4 w-4 text-cyan-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(isSaving, onClose)}
      onBackdropClick={isSaving ? undefined : onClose}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={() => { void onApply(); }}
            isBusy={isSaving}
            disabled={!settingsReady}
            icon={mode === 'create'
              ? <Plus className="h-3.5 w-3.5" aria-hidden />
              : <Save className="h-3.5 w-3.5" aria-hidden />}
            label={t(mode === 'create' ? 'actions.create' : 'actions.save')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        {settingsReady ? <SettingsDialogError message={formError} /> : <SettingsDialogNotLoaded />}

        <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
          <div className={cn(fieldClass, 'sm:col-span-2')}>
            <label className={SETTINGS_SUBSECTION_LABEL_CLASS}>
              {t('settings.cultures.form.locale')}
            </label>
            <UiAutocomplete
              value={form.locale}
              items={localeItems}
              onChange={(event) => update('locale', event.target.value)}
              placeholder={t('settings.cultures.form.localePlaceholder')}
              ariaLabel={t('settings.cultures.form.locale')}
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              closeOnSelect
            />
          </div>

          <div className={fieldClass}>
            <label className={SETTINGS_SUBSECTION_LABEL_CLASS}>
              {t('settings.cultures.calendar')}
            </label>
            <UiSelect
              value={form.calendar}
              ariaLabel={t('settings.cultures.calendar')}
              onChange={(event) => update('calendar', event.target.value as PlatformCulturePack['calendar'])}
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
            >
              {CULTURE_CALENDAR_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{t(`settings.cultures.calendar.${option.value}`)}</option>
              ))}
            </UiSelect>
          </div>

          <div className={fieldClass}>
            <label className={SETTINGS_SUBSECTION_LABEL_CLASS}>
              {t('settings.cultures.direction')}
            </label>
            <UiSelect
              value={form.direction}
              ariaLabel={t('settings.cultures.direction')}
              onChange={(event) => update('direction', event.target.value as PlatformCulturePack['direction'])}
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
            >
              {CULTURE_DIRECTION_OPTIONS.map((direction) => (
                <option key={direction} value={direction}>{t(`settings.cultures.form.direction.${direction}`)}</option>
              ))}
            </UiSelect>
          </div>

          <div className={fieldClass}>
            <label className={SETTINGS_SUBSECTION_LABEL_CLASS}>
              {t('settings.cultures.form.timezone')}
            </label>
            <UiAutocomplete
              value={form.defaultTimezone ?? ''}
              items={timezoneItems}
              onChange={(event) => update('defaultTimezone', event.target.value || undefined)}
              placeholder={t('settings.cultures.form.timezonePlaceholder')}
              ariaLabel={t('settings.cultures.form.timezone')}
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              closeOnSelect
            />
          </div>

          <div className={fieldClass}>
            <SettingsLabelInfoRow
              label={t('settings.cultures.form.font')}
              labelInfo={t('settings.cultures.form.fontHint')}
              infoLabel={t('settings.cultures.form.font')}
              labelClassName={SETTINGS_SUBSECTION_LABEL_CLASS}
              reserveInfoSlot={false}
            />
            <UiSelect
              value={selectedFontId}
              ariaLabel={t('settings.cultures.form.font')}
              onChange={(event) => updateDefaultFont(event.target.value)}
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
            >
              {fontOptions.map((font) => (
                <option key={font.id} value={font.id}>
                  {isWebFontId(font.id) ? t('settings.cultures.form.fontUploaded', { name: font.label }) : font.label}
                </option>
              ))}
            </UiSelect>
            {selectedFont ? (
              <p
                className={cn('mt-1 ps-[4px] text-sm', TEXT_DEFAULT_CLASS)}
                style={{ fontFamily: `"${selectedFont.family}", ui-sans-serif, system-ui, sans-serif` }}
              >
                {t('settings.cultures.form.fontSample')}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </CreateEditModalShell>
  );
};
