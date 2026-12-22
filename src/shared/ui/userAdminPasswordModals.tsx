import React from 'react';
import { Loader2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { profileKey } from '../../core/culture/translations/cultureKeyHelpers';
import type { UserRecord } from '../api/queries/users';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';
import { AppButton } from './AppButton';
import { ConfirmDialogShell } from './ConfirmDialogShell';
import { CreateEditModalShell } from './CreateEditModalShell';
import { FormField } from './FormSection';
import { PasswordStrengthHints } from './PasswordStrengthHints';
import { UiPasswordInput } from './HeroFieldControls';
import { ChangePasswordActionIcon, ResetPasswordActionIcon } from './userPasswordGridActions';

/** Pass one of these as `error` to mark its field; the dialog shows its own wording. Any other text is a form error. */
export const USER_PASSWORD_MISMATCH = 'PASSWORD_MISMATCH';
export const USER_PASSWORD_TOO_SHORT = 'PASSWORD_TOO_SHORT';

export type UserChangePasswordModalProps = {
  user: UserRecord | null;
  newPassword: string;
  confirmPassword: string;
  error: string | null;
  isSaving: boolean;
  onNewPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
};

export const UserChangePasswordModal: React.FC<UserChangePasswordModalProps> = ({
  user,
  newPassword,
  confirmPassword,
  error,
  isSaving,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();

  if (!user) return null;

  const mismatchError = error === USER_PASSWORD_MISMATCH;
  const newPasswordFieldError = error === USER_PASSWORD_TOO_SHORT;
  const modalError = error && !mismatchError && !newPasswordFieldError ? error : null;

  return (
    <CreateEditModalShell
      size="md"
      title={t('actions.changePassword')}
      icon={<ChangePasswordActionIcon />}
      subtitle={interpolateOperationsTemplate(t('users.modal.changePasswordSubtitle'), { email: user.email })}
      onClose={onClose}
      closeDisabled={isSaving}
      footer={(
        <>
          <AppButton intent="cancel" onClick={onClose} disabled={isSaving}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" onClick={onSubmit} disabled={isSaving}>
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ChangePasswordActionIcon />}
            {isSaving ? t('actions.saving') : t('users.modal.change')}
          </AppButton>
        </>
      )}
    >
      <div className="space-y-3">
        <FormField
          label={t(profileKey('fields.newPassword'))}
          error={newPasswordFieldError ? t('users.validation.passwordMinLength') : null}
        >
          <UiPasswordInput
            size="sm"
            value={newPassword}
            onChange={(e) => onNewPasswordChange(e.target.value)}
            ariaLabel={t(profileKey('fields.newPassword'))}
          />
        </FormField>

        <FormField
          label={t('users.modal.confirmPassword')}
          error={mismatchError ? t('auth.public.passwordsDoNotMatch') : null}
        >
          <UiPasswordInput
            size="sm"
            value={confirmPassword}
            onChange={(e) => onConfirmPasswordChange(e.target.value)}
            ariaLabel={t('users.modal.confirmPassword')}
          />
        </FormField>

        <PasswordStrengthHints password={newPassword} />
      </div>

      {modalError ? <p role="alert" className="mt-3 text-xs font-semibold text-rose-600"><bdi>{modalError}</bdi></p> : null}
    </CreateEditModalShell>
  );
};

export type UserResetPasswordModalProps = {
  user: UserRecord | null;
  error: string | null;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
};

export const UserResetPasswordModal: React.FC<UserResetPasswordModalProps> = ({
  user,
  error,
  isSaving,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();

  if (!user) return null;

  return (
    <ConfirmDialogShell
      size="md"
      title={t('users.modal.reset')}
      icon={<ResetPasswordActionIcon />}
      iconToneClassName="text-indigo-600"
      onClose={onClose}
      onConfirm={onSubmit}
      confirmIntent="warning"
      confirmIcon={<ResetPasswordActionIcon />}
      confirmLabel={t('users.modal.reset')}
      confirmingLabel={t('users.modal.processing')}
      isConfirming={isSaving}
      error={error ? <bdi>{error}</bdi> : null}
    >
      {interpolateOperationsTemplate(t('users.modal.resetPasswordBody'), { email: user.email })}
    </ConfirmDialogShell>
  );
};
