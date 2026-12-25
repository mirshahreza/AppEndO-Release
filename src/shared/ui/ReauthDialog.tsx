import React, { useId, useState } from 'react';
import { Loader2, ShieldCheck, X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { authPublicKey, profileKey } from '../../core/culture/translations/cultureKeyHelpers';
import { SecondFactorError, useReauthMutation, useSecondFactorStatusQuery } from '../api/queries/secondFactor';
import { useAuthPublicConfig } from '../lib/authPublicConfig';
import { serverErrorText } from '../lib/serverErrorText';
import { AppButton } from './AppButton';
import { CreateEditModalShell } from './CreateEditModalShell';
import { FormField } from './FormSection';
import { UiInput, UiPasswordInput } from './HeroFieldControls';
import { TEXT_SECONDARY_CLASS } from './neutralTones';

const key = (suffix: string) => authPublicKey(`reauth.${suffix}`);

/** A new sign-in at the provider that ends on this page again. */
const providerHref = (providerId: string): string => {
  const { pathname, search } = window.location;
  return `/api/auth/oauth/${encodeURIComponent(providerId)}/start?reauth=1&return=${encodeURIComponent(pathname + search)}`;
};

type ReauthDialogProps = { onCancel: () => void; onConfirmed: () => void };

/** #327 — the code when two-step sign-in is on, otherwise the password or a new sign-in at the provider. */
export const ReauthDialog: React.FC<ReauthDialogProps> = ({ onCancel, onConfirmed }) => {
  const t = useOptionalCultureT();
  const formId = useId();
  const status = useSecondFactorStatusQuery();
  const { config } = useAuthPublicConfig();
  const reauth = useReauthMutation();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const asksCode = status.data?.enabled === true;
  const providers = status.data && !asksCode ? config?.identityProviders ?? [] : [];

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!value.trim() || !status.data || reauth.isPending) return;
    setError(null);
    try {
      await reauth.mutateAsync(asksCode ? { otpCode: value } : { password: value });
      onConfirmed();
    } catch (cause) {
      setValue('');
      setError((cause instanceof SecondFactorError && serverErrorText(cause.data, t)) || t(key('failed')));
    }
  };

  const shownError = error ?? (status.isError ? t(key('failed')) : null);

  return (
    <CreateEditModalShell
      size="sm"
      backdropClassName="z-[400]"
      ariaLabel={t(key('title'))}
      title={t(key('title'))}
      icon={<ShieldCheck />}
      onClose={onCancel}
      closeDisabled={reauth.isPending}
      showStudioToolsMenu={false}
      showFeedbackButton={false}
      footer={(
        <>
          <AppButton intent="cancel" onClick={onCancel} disabled={reauth.isPending}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t(profileKey('actions.cancel'))}
          </AppButton>
          <AppButton intent="primary" type="submit" form={formId} disabled={!value.trim() || !status.data || reauth.isPending}>
            {reauth.isPending
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              : <ShieldCheck className="h-3.5 w-3.5" aria-hidden />}
            {t(key(reauth.isPending ? 'confirming' : 'confirm'))}
          </AppButton>
        </>
      )}
    >
      {status.isLoading ? (
        <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-hidden />
      ) : (
        <form id={formId} onSubmit={(event) => void handleSubmit(event)} className="space-y-3" noValidate>
          <p className={`text-xs ${TEXT_SECONDARY_CLASS}`}>{t(key(asksCode ? 'introCode' : 'introPassword'))}</p>
          {asksCode ? (
            <FormField label={t(authPublicKey('verificationCode'))}>
              <UiInput
                size="md"
                autoFocus
                autoComplete="one-time-code"
                autoDir={false}
                aiAssist={false}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                ariaLabel={t(authPublicKey('verificationCode'))}
              />
            </FormField>
          ) : (
            <FormField label={t(authPublicKey('password'))}>
              <UiPasswordInput
                size="md"
                autoFocus
                autoComplete="current-password"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                ariaLabel={t(authPublicKey('password'))}
              />
            </FormField>
          )}
          {shownError ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{shownError}</bdi></p> : null}
          {providers.length > 0 ? (
            <div className="space-y-2">
              <p className={`text-xs ${TEXT_SECONDARY_CLASS}`}>{t(key('orProvider'))}</p>
              <div className="flex flex-wrap gap-2">
                {providers.map((provider) => (
                  <AppButton key={provider.id} intent="secondary" size="sm" onClick={() => window.location.assign(providerHref(provider.id))}>
                    {provider.label}
                  </AppButton>
                ))}
              </div>
            </div>
          ) : null}
        </form>
      )}
    </CreateEditModalShell>
  );
};
