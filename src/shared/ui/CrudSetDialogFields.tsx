import React from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import {
  CRUD_SET_CONFIRM_DIALOG_SIZES,
  CRUD_SET_CONFIRM_INITIAL_FOCUS,
  CRUD_SET_DIALOG_BACKDROP_BLURS,
  CRUD_SET_DIALOG_BACKDROP_TINTS,
  CRUD_SET_DIALOG_BACKDROP_TRANSPARENCY,
  CRUD_SET_FORM_DIALOG_SIZES,
  CRUD_SET_VIEW_KINDS,
  RECORD_FORM_DEFAULT_SIDE_PANEL_BACKGROUND_COLOR,
  RECORD_FORM_SIDE_PANEL_BACKGROUNDS,
  RECORD_FORM_SIDE_PANEL_PLACEMENTS,
  crudSetDialogBackdropBlur,
  crudSetDialogBackdropTint,
  crudSetDialogBackdropTransparency,
  crudSetDialogCloseOnEscape,
  crudSetDialogComponentName,
  crudSetDialogConfirmInitialFocus,
  crudSetDialogConfirmSize,
  crudSetDialogFormSize,
  crudSetDialogShowCloseButton,
  crudSetDialogShowFooter,
  crudSetDialogShowHeader,
  crudSetDialogSidePanelBackground,
  crudSetDialogSidePanelBackgroundColor,
  crudSetDialogSidePanelPinnable,
  crudSetDialogSidePanelPlacement,
  crudSetDialogSidePanelShowTitle,
  crudSetDialogSidePanelSplitter,
  crudSetDialogSidePanelTitle,
  crudSetDialogSidePanelTitleInHeader,
  crudSetViewKind,
  isCrudSetConfirmDialogSize,
  isCrudSetConfirmInitialFocus,
  isCrudSetDialogBackdropBlur,
  isCrudSetDialogBackdropTint,
  isCrudSetDialogBackdropTransparency,
  isCrudSetFormDialogSize,
  isCrudSetViewKind,
  isRecordFormSidePanelBackground,
  isRecordFormSidePanelPlacement,
  type CrudSetDialogsConfig,
} from '../../domain/component-designer/crudSetSpec';
import { FormField } from './FormSection';
import { CrudSetConfigCheckbox } from './CrudSetConfigCheckbox';
import { UiSelect } from './HeroFieldControls';
import { UiInput } from './ai-field-assist/AiAssistInput';
import { UiColorPicker } from './UiColorPicker';

export type CrudSetDialogFieldsProps = {
  dialogs: CrudSetDialogsConfig;
  onChange: (next: CrudSetDialogsConfig) => void;
  fieldClassName?: string;
  selectClassName?: string;
};

/** CreateEditModalShell + ConfirmDialogShell chrome for the CRUD Set wizard and living sample. */
export const CrudSetDialogFields: React.FC<CrudSetDialogFieldsProps> = ({
  dialogs,
  onChange,
  fieldClassName,
  selectClassName,
}) => {
  const t = useOptionalCultureT();
  const spec = { dialogs };
  const patch = (partial: Partial<CrudSetDialogsConfig>) => onChange({ ...dialogs, ...partial });

  return (
    <>
      <FormField label={t('crudSet.fields.dialog.formDialogSize')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetDialogFormSize(spec)}
          onChange={(event) => {
            if (isCrudSetFormDialogSize(event.target.value)) {
              patch({ formSize: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.dialog.formDialogSize')}
        >
          {CRUD_SET_FORM_DIALOG_SIZES.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.formDialogSize.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.dialog.confirmDialogSize')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetDialogConfirmSize(spec)}
          onChange={(event) => {
            if (isCrudSetConfirmDialogSize(event.target.value)) {
              patch({ confirmSize: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.dialog.confirmDialogSize')}
        >
          {CRUD_SET_CONFIRM_DIALOG_SIZES.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.confirmDialogSize.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.dialog.closeButton')}
        checked={crudSetDialogShowCloseButton(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ showCloseButton: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.dialog.escapeClose')}
        checked={crudSetDialogCloseOnEscape(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ closeOnEscape: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.dialog.standardHeader')}
        checked={crudSetDialogShowHeader(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ showHeader: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.dialog.standardFooter')}
        checked={crudSetDialogShowFooter(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ showFooter: checked })}
      />
      <FormField label={t('crudSet.fields.dialog.confirmInitialFocus')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetDialogConfirmInitialFocus(spec)}
          onChange={(event) => {
            if (isCrudSetConfirmInitialFocus(event.target.value)) {
              patch({ confirmInitialFocus: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.dialog.confirmInitialFocus')}
        >
          {CRUD_SET_CONFIRM_INITIAL_FOCUS.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.confirmInitialFocus.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.dialog.backdropTint')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetDialogBackdropTint(spec)}
          onChange={(event) => {
            if (isCrudSetDialogBackdropTint(event.target.value)) {
              patch({ backdropTint: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.dialog.backdropTint')}
        >
          {CRUD_SET_DIALOG_BACKDROP_TINTS.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.dialogBackdropTint.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.dialog.backdropBlur')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetDialogBackdropBlur(spec)}
          onChange={(event) => {
            if (isCrudSetDialogBackdropBlur(event.target.value)) {
              patch({ backdropBlur: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.dialog.backdropBlur')}
        >
          {CRUD_SET_DIALOG_BACKDROP_BLURS.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.dialogBackdropBlur.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.dialog.backdropTransparency')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetDialogBackdropTransparency(spec)}
          onChange={(event) => {
            if (isCrudSetDialogBackdropTransparency(event.target.value)) {
              patch({ backdropTransparency: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.dialog.backdropTransparency')}
        >
          {CRUD_SET_DIALOG_BACKDROP_TRANSPARENCY.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.dialogBackdropTransparency.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField
        label={t('crudSet.fields.dialog.sidePanelPlacement')}
        hint={t('crudSet.fields.dialog.sidePanelPlacementHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetDialogSidePanelPlacement(spec)}
          onChange={(event) => {
            if (isRecordFormSidePanelPlacement(event.target.value)) {
              patch({ sidePanelPlacement: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.dialog.sidePanelPlacement')}
        >
          {RECORD_FORM_SIDE_PANEL_PLACEMENTS.map((placement) => (
            <option key={placement} value={placement}>
              {t(`crudSet.fields.option.sidePanelPlacement.${placement}`)}
            </option>
          ))}
        </UiSelect>
      </FormField>
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.dialog.pinButton')}
        checked={crudSetDialogSidePanelPinnable(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ sidePanelPinnable: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.dialog.splitter')}
        checked={crudSetDialogSidePanelSplitter(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ sidePanelSplitter: checked })}
      />
      <FormField
        label={t('crudSet.fields.dialog.sidePanelBackground')}
        hint={t('crudSet.fields.dialog.sidePanelBackgroundHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetDialogSidePanelBackground(spec)}
          onChange={(event) => {
            if (isRecordFormSidePanelBackground(event.target.value)) {
              patch({ sidePanelBackground: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.dialog.sidePanelBackground')}
        >
          {RECORD_FORM_SIDE_PANEL_BACKGROUNDS.map((source) => (
            <option key={source} value={source}>
              {t(`crudSet.fields.option.sidePanelBackground.${source}`)}
            </option>
          ))}
        </UiSelect>
      </FormField>
      {crudSetDialogSidePanelBackground(spec) === 'custom' ? (
        <FormField label={t('crudSet.fields.dialog.sidePanelColor')} className={fieldClassName} reserveHintSlot={false}>
          <UiColorPicker
            size="sm"
            variant="popover"
            format="hex"
            showPresets
            value={crudSetDialogSidePanelBackgroundColor(spec)}
            onChange={(sidePanelBackgroundColor) => patch({
              sidePanelBackgroundColor: sidePanelBackgroundColor || RECORD_FORM_DEFAULT_SIDE_PANEL_BACKGROUND_COLOR,
            })}
            ariaLabel={t('crudSet.fields.dialog.sidePanelColor')}
          />
        </FormField>
      ) : null}
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.dialog.sidePanelTitle')}
        checked={crudSetDialogSidePanelShowTitle(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patch({ sidePanelShowTitle: checked })}
      />
      {crudSetDialogSidePanelShowTitle(spec) ? (
        <>
          <CrudSetConfigCheckbox
            label={t('crudSet.fields.dialog.titleInHeader')}
            checked={crudSetDialogSidePanelTitleInHeader(spec)}
            fieldClassName={fieldClassName}
            selectClassName={selectClassName}
            onChange={(checked) => patch({ sidePanelTitleInHeader: checked })}
          />
          <FormField
            label={t('crudSet.fields.dialog.sidePanelHeader')}
            hint={t('crudSet.fields.dialog.sidePanelHeaderHint')}
            className={fieldClassName}
            reserveHintSlot={false}
          >
            <UiInput
              size="sm"
              autoDir={false}
              value={crudSetDialogSidePanelTitle(spec)}
              onChange={(event) => patch({ sidePanelTitle: event.target.value })}
              ariaLabel={t('crudSet.fields.dialog.sidePanelHeader')}
            />
          </FormField>
        </>
      ) : null}
      <FormField
        label={t('crudSet.fields.dialog.createComponent')}
        hint={t('crudSet.fields.dialog.createComponentHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiInput
          size="sm"
          autoDir={false}
          value={crudSetDialogComponentName(spec, 'create')}
          onChange={(event) => patch({ createComponent: event.target.value })}
          ariaLabel={t('crudSet.fields.dialog.createComponent')}
        />
      </FormField>
      <FormField
        label={t('crudSet.fields.dialog.editComponent')}
        hint={t('crudSet.fields.dialog.editComponentHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiInput
          size="sm"
          autoDir={false}
          value={crudSetDialogComponentName(spec, 'edit')}
          onChange={(event) => patch({ editComponent: event.target.value })}
          ariaLabel={t('crudSet.fields.dialog.editComponent')}
        />
      </FormField>
      <FormField
        label={t('crudSet.fields.dialog.viewComponent')}
        hint={t('crudSet.fields.dialog.viewComponentHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiInput
          size="sm"
          autoDir={false}
          value={crudSetDialogComponentName(spec, 'view')}
          onChange={(event) => patch({ viewComponent: event.target.value })}
          ariaLabel={t('crudSet.fields.dialog.viewComponent')}
        />
      </FormField>
      <FormField
        label={t('crudSet.fields.dialog.viewBody')}
        hint={t('crudSet.fields.dialog.viewBodyHint')}
        className={fieldClassName}
        reserveHintSlot={false}
      >
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetViewKind(spec)}
          onChange={(event) => patch({
            viewKind: isCrudSetViewKind(event.target.value) ? event.target.value : 'record-form',
          })}
          ariaLabel={t('crudSet.fields.dialog.viewBody')}
        >
          {CRUD_SET_VIEW_KINDS.map((kind) => (
            <option key={kind} value={kind}>{t(`crudSet.fields.option.viewKind.${kind}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      {crudSetViewKind(spec) === 'json' ? (
        <FormField
          label={t('crudSet.fields.dialog.jsonField')}
          hint={t('crudSet.fields.dialog.jsonFieldHint')}
          className={fieldClassName}
          reserveHintSlot={false}
        >
          <UiInput
            size="sm"
            autoDir={false}
            value={dialogs.jsonField ?? ''}
            onChange={(event) => patch({ jsonField: event.target.value })}
            ariaLabel={t('crudSet.fields.dialog.jsonField')}
          />
        </FormField>
      ) : null}
      {crudSetViewKind(spec) === 'thread' ? (
        <>
          <FormField label={t('crudSet.fields.dialog.threadItemsField')} className={fieldClassName} reserveHintSlot={false}>
            <UiInput
              size="sm"
              autoDir={false}
              value={dialogs.threadItemsField ?? 'messages'}
              onChange={(event) => patch({ threadItemsField: event.target.value })}
              ariaLabel={t('crudSet.fields.dialog.threadItemsField')}
            />
          </FormField>
          <FormField label={t('crudSet.fields.dialog.threadRoleField')} className={fieldClassName} reserveHintSlot={false}>
            <UiInput
              size="sm"
              autoDir={false}
              value={dialogs.threadRoleField ?? 'role'}
              onChange={(event) => patch({ threadRoleField: event.target.value })}
              ariaLabel={t('crudSet.fields.dialog.threadRoleField')}
            />
          </FormField>
          <FormField label={t('crudSet.fields.dialog.threadBodyField')} className={fieldClassName} reserveHintSlot={false}>
            <UiInput
              size="sm"
              autoDir={false}
              value={dialogs.threadBodyField ?? 'body'}
              onChange={(event) => patch({ threadBodyField: event.target.value })}
              ariaLabel={t('crudSet.fields.dialog.threadBodyField')}
            />
          </FormField>
        </>
      ) : null}
    </>
  );
};
