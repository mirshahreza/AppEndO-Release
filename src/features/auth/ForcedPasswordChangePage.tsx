import React, { useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useCultureT } from '../../core/culture/CultureContext';
import { authPublicKey } from '../../core/culture/translations/cultureKeyHelpers';
import { useChangeMyPasswordMutation } from '../../shared/api/queries/profile';
import { isPasswordLongEnough, passwordMinLengthFor } from '../../shared/api/contracts/auth/passwordPolicy';
import { serverErrorText } from '../../shared/lib/serverErrorText';
import { AppButton } from '../../shared/ui/AppButton';
import { AppSurfaceBox } from '../../shared/ui/AppSurfaceBox';
import { PasswordStrengthHints } from '../../shared/ui/PasswordStrengthHints';
import { UiPasswordInput } from '../../shared/ui/HeroFieldControls';

const key = (suffix: string) => authPublicKey(`forcedPasswordChange.${suffix}`);

/**
 * #437 — the only screen a user who must change their password can reach. The server answers 403
 * `PASSWORD_CHANGE_REQUIRED` on every other route. A successful change ends the session (the server
 * clears the cookies), so the user signs in again with the new password.
 */
export const ForcedPasswordChangePage: React.FC = () => {
  const t = useCultureT();
  const { logout, currentUser } = useAuth();
  const minLength = passwordMinLengthFor(currentUser?.roles ?? []);
  const changePassword = useChangeMyPasswordMutation();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const sameAsCurrent = newPassword.length > 0 && newPassword === currentPassword;
  const canSubmit = Boolean(currentPassword)
    && isPasswordLongEnough(newPassword, minLength)
    && newPassword === confirmPassword
    && !sameAsCurrent
    && !changePassword.isPending;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setError(null);
    try {
      const { data, response } = await changePassword.mutateAsync({ currentPassword, newPassword });
      if (response.ok && data.success) {
        await logout();
        return;
      }
      setError(serverErrorText({ errorKey: (data as { errorKey?: unknown }).errorKey }, t) || t(key('failed')));
    } catch {
      setError(t(key('failed')));
    }
  };

  return (
    <div
      className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10"
      data-testid="forced-password-change"
    >
      <form className="w-full max-w-md" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <AppSurfaceBox title={t(key('title'))} bodyClassName="flex flex-col gap-4">
          <p className="text-sm text-slate-600">{t(key('intro'))}</p>
          <UiPasswordInput
            size="md"
            label={t(key('currentPassword'))}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            autoComplete="current-password"
            autoFocus
          />
          <UiPasswordInput
            size="md"
            label={t(key('newPassword'))}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            autoComplete="new-password"
            isInvalid={sameAsCurrent}
            errorMessage={sameAsCurrent ? t(key('sameAsCurrent')) : undefined}
          />
          <UiPasswordInput
            size="md"
            label={t(key('confirmPassword'))}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            isInvalid={mismatch}
            errorMessage={mismatch ? t(key('mismatch')) : undefined}
          />
          <PasswordStrengthHints password={newPassword} minLength={minLength} />
          {error ? <p className="text-xs font-semibold text-rose-600" role="alert">{error}</p> : null}
          <div className="flex items-center justify-between gap-2 pt-1">
            <AppButton intent="cancel" type="button" onClick={() => void logout()}>
              <LogOut className="h-3.5 w-3.5" />
              {t(key('signOut'))}
            </AppButton>
            <AppButton intent="primary" type="submit" disabled={!canSubmit}>
              <KeyRound className="h-3.5 w-3.5" />
              {changePassword.isPending ? t(key('saving')) : t(key('submit'))}
            </AppButton>
          </div>
        </AppSurfaceBox>
      </form>
    </div>
  );
};
