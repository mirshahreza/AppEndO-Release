import React from 'react';
import { Loader2, Plus, ShieldPlus, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  FormSection,
  UiInput,
  resolveFormFieldPairGridClass,
} from '../../../shared/ui';
import type { RoleFormState } from '../types';

type RoleCreateModalProps = {
  open: boolean;
  form: RoleFormState;
  onFormChange: (form: RoleFormState) => void;
  formError: string | null;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
};

export const RoleCreateModal: React.FC<RoleCreateModalProps> = ({
  open,
  form,
  onFormChange,
  formError,
  isSaving,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();

  if (!open) return null;

  const title = t('roles.form.createTitle');
  const nameRequiredMsg = t('roles.form.nameRequired');
  const isNameFieldError = formError === nameRequiredMsg;
  const isNameInvalid = isNameFieldError || (Boolean(formError) && !form.name.trim());
  const modalError = formError && !isNameFieldError ? formError : null;

  return (
    <CreateEditModalShell
      size="lg"
      title={(
        <span className="inline-flex min-w-0 items-center gap-2">
          <ShieldPlus className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          {title}
        </span>
      )}
      ariaLabel={title}
      onClose={onClose}
      closeOnEscape={!isSaving}
      showCloseButton={!isSaving}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose} disabled={isSaving}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" onClick={onSubmit} disabled={isSaving}>
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {isSaving ? t('roles.form.creating') : t('roles.form.createTitle')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        {modalError ? (
          <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{modalError}</bdi></p>
        ) : null}

        <FormSection
          title={t('roles.form.section')}
          hint={t('roles.form.sectionHint')}
        >
          <div className={resolveFormFieldPairGridClass(true)}>
            <FormField
              label={t('columns.common.name')}
              required
              invalid={isNameInvalid}
              error={isNameFieldError ? nameRequiredMsg : undefined}
              hint={t('roles.form.nameHint')}
            >
              <UiInput
                size="sm"
                autoDir={false}
                dir={form.name ? 'ltr' : undefined}
                autoFocus
                value={form.name}
                onChange={(e) => onFormChange({ ...form, name: e.target.value })}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || isSaving) return;
                  event.preventDefault();
                  onSubmit();
                }}
                placeholder={t('roles.form.namePlaceholder')}
                ariaLabel={t('columns.common.name')}
                className="font-mono"
                isInvalid={isNameInvalid}
                errorMessage={isNameFieldError ? nameRequiredMsg : undefined}
              />
            </FormField>
            <FormField label={t('columns.common.note')} hint={t('roles.form.noteHint')}>
              <UiInput
                size="sm"
                autoDir
                value={form.note}
                onChange={(e) => onFormChange({ ...form, note: e.target.value })}
                placeholder={t('roles.form.notePlaceholder')}
                ariaLabel={t('columns.common.note')}
              />
            </FormField>
          </div>
        </FormSection>
      </div>
    </CreateEditModalShell>
  );
};
