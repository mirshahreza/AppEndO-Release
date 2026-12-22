import React, { Suspense, lazy } from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import type { BaseInfoEditForm } from '../api/contracts/base-info/editForm';
import {
  RECORD_FORM_SIDE_PANEL_WIDTH_PX,
  resolveRecordFormSidePanelBackgroundColor,
  type CrudSetGridColumn,
} from '../../domain/component-designer/crudSetSpec';

import { UiColorField } from '../../components/ui/UiColorField';
import { CrudSetConfigCheckbox } from './CrudSetConfigCheckbox';
import { FormField, FormSection } from './FormSection';
import { UiTextarea } from './HeroFieldControls';
import { UiInput } from './ai-field-assist/AiAssistInput';
import { RECORD_FORM_DOCKED_MAIN_CLASS } from './RecordForm';

const DesignerCodeEditorField = lazy(() => import('./DesignerFormFields').then((module) => ({
  default: module.DesignerCodeEditorField,
})));
import { INSPECTOR_RAIL_TITLE_CLASS } from './surfaceClasses';

const UI_HTML_EDITOR_HEIGHT_PX = 320;

export type BaseInfoFormFieldsProps = {
  form: BaseInfoEditForm;
  onFormChange: (updater: (previous: BaseInfoEditForm) => BaseInfoEditForm) => void;
  isCreateMode: boolean;
  parentDisplayValue: string;
  titleFieldError?: string | null;
  /** Save error that belongs to no single field; shows above the main fields. */
  formError?: string | null;
};

const NOTE_TEXTAREA_ROWS = 2;

/** Column metadata for designer hidden fields and CRUD bridges — not the render tree. */
export const BASE_INFO_RECORD_FORM_COLUMNS: CrudSetGridColumn[] = [
  { field: 'isActive', label: 'Active', cellKind: 'boolean-icon', formPlacement: 'side' },
  { field: 'parentDisplay', label: 'Parent', formPlacement: 'side' },
  { field: 'childDigits', label: 'Child Digits', formPlacement: 'main' },
  { field: 'title', label: 'Title (canonical)', formPlacement: 'main' },
  { field: 'note', label: 'Note (canonical)', formPlacement: 'main', formControl: 'textarea' },
  { field: 'viewOrder', label: 'View Order', formPlacement: 'side' },
  { field: 'value', label: 'Value', formPlacement: 'side' },
  { field: 'metadata', label: 'Metadata', formPlacement: 'main', formControl: 'textarea' },
  { field: 'uiColor', label: 'UI Color', formPlacement: 'side', formControl: 'color' },
  { field: 'uiHtml', label: 'UI Html', formPlacement: 'main', formControl: 'html' },
];

const patchForm = (
  onFormChange: BaseInfoFormFieldsProps['onFormChange'],
  updater: (previous: BaseInfoEditForm) => BaseInfoEditForm,
) => {
  onFormChange(updater);
};

export const BaseInfoFormFields: React.FC<BaseInfoFormFieldsProps> = ({
  form,
  onFormChange,
  isCreateMode,
  parentDisplayValue,
  titleFieldError,
  formError,
}) => {
  const t = useOptionalCultureT();
  const setScalar = (key: keyof BaseInfoEditForm, value: string) => {
    patchForm(onFormChange, (previous) => ({ ...previous, [key]: value }));
  };

  const sideFill = resolveRecordFormSidePanelBackgroundColor('theme');

  const titleField = (
    <FormField
      label={t('baseInfo.fields.title')}
      required
      invalid={Boolean(titleFieldError)}
      error={titleFieldError ?? undefined}
    >
      <UiInput
        size="sm"
        value={form.title}
        ariaLabel={t('baseInfo.fields.title')}
        onChange={(event) => setScalar('title', event.target.value)}
      />
    </FormField>
  );

  // Stacks by its own width, not the viewport: the form also sits in narrow dialogs.
  return (
    <div className="@container flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col items-stretch overflow-y-auto @min-[640px]:flex-row @min-[640px]:overflow-hidden"
        data-testid="record-form"
        data-docked="true"
      >
        <div className={cn(RECORD_FORM_DOCKED_MAIN_CLASS, '@max-[640px]:flex-none @max-[640px]:overflow-visible')} data-testid="record-form-main">
          {formError ? (
            <p role="alert" className="mb-2 text-xs font-semibold text-rose-600"><bdi>{formError}</bdi></p>
          ) : null}
          <div className="flex flex-col gap-1">
            <div className="flex flex-col gap-3">
              {isCreateMode ? (
                <FormField label={t('baseInfo.fields.childDigits')}>
                  <UiInput
                    size="sm"
                    dir="ltr"
                    value={form.childDigits}
                    ariaLabel={t('baseInfo.fields.childDigits')}
                    onChange={(event) => setScalar('childDigits', event.target.value)}
                  />
                </FormField>
              ) : null}
              {titleField}
              <FormField label={t('baseInfo.fields.note')}>
                <UiTextarea
                  value={form.note}
                  ariaLabel={t('baseInfo.fields.note')}
                  rows={NOTE_TEXTAREA_ROWS}
                  onChange={(event) => setScalar('note', event.target.value)}
                />
              </FormField>
            </div>

            <FormSection
              title={t('baseInfo.fields.presentation')}
              divided
              hint={t('baseInfo.fields.presentationHint')}
            >
              <FormField label={t('baseInfo.fields.metadata')}>
                <UiTextarea
                  value={form.metadata}
                  ariaLabel={t('baseInfo.fields.metadata')}
                  rows={NOTE_TEXTAREA_ROWS}
                  dir="ltr"
                  className="font-mono"
                  onChange={(event) => setScalar('metadata', event.target.value)}
                />
              </FormField>
              <FormField label={t('baseInfo.fields.uiHtml')}>
                <Suspense fallback={<div className="min-h-8 w-full" aria-hidden />}>
                  <DesignerCodeEditorField
                    language="html"
                    value={form.uiHtml}
                  onChange={(html) => setScalar('uiHtml', html)}
                  editorHeight={UI_HTML_EDITOR_HEIGHT_PX}
                  lineNumbers
                  wordWrap
                  minimap={false}
                  aiAssist={false}
                  ariaLabel={t('baseInfo.fields.uiHtml')}
                  placeholder='<i data-lucide="User"></i>'
                  className="min-w-0"
                />
                </Suspense>
              </FormField>
            </FormSection>
          </div>
        </div>

        <aside
          className="flex w-full shrink-0 flex-col self-stretch border-t border-[color:var(--app-inspector-rail-border)] @min-[640px]:min-h-0 @min-[640px]:w-[var(--record-form-side-width)] @min-[640px]:overflow-hidden @min-[640px]:border-s @min-[640px]:border-t-0"
          style={{ '--record-form-side-width': `${RECORD_FORM_SIDE_PANEL_WIDTH_PX}px`, backgroundColor: sideFill } as React.CSSProperties}
          data-testid="record-form-side"
          data-placement="end"
          data-docked="true"
        >
          <div className="flex h-9 shrink-0 items-center border-b border-slate-200 px-3">
            <h3 className={INSPECTOR_RAIL_TITLE_CLASS}>{t('baseInfo.fields.statusAndDisplay')}</h3>
          </div>
          <div className="flex flex-col gap-3 p-3 @min-[640px]:min-h-0 @min-[640px]:flex-1 @min-[640px]:overflow-y-auto">
            <FormField label={t('baseInfo.fields.parent')}>
              <p className="text-sm text-slate-700">{parentDisplayValue}</p>
            </FormField>
            <CrudSetConfigCheckbox
              label={t('baseInfo.fields.active')}
              checked={form.isActive}
              control="checkbox"
              onChange={(next) => patchForm(onFormChange, (previous) => ({ ...previous, isActive: next }))}
            />
            <FormField label={t('baseInfo.fields.viewOrder')}>
              <UiInput
                size="sm"
                dir="ltr"
                value={form.viewOrder}
                ariaLabel={t('baseInfo.fields.viewOrder')}
                onChange={(event) => setScalar('viewOrder', event.target.value)}
              />
            </FormField>
            <FormField label={t('baseInfo.fields.value')}>
              <UiInput
                size="sm"
                dir="ltr"
                value={form.value}
                ariaLabel={t('baseInfo.fields.value')}
                onChange={(event) => setScalar('value', event.target.value)}
              />
            </FormField>
            <FormField label={t('baseInfo.fields.uiColor')}>
              <UiColorField
                value={form.uiColor}
                ariaLabel={t('baseInfo.fields.uiColor')}
                clearable
                onChange={(next) => setScalar('uiColor', next)}
              />
            </FormField>
          </div>
        </aside>
      </div>
    </div>
  );
};
