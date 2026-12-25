import React, { useId, useState } from 'react';
import { Check, Copy, KeyRound, Loader2, ShieldCheck, ShieldOff, X } from 'lucide-react';
import { useCultureT } from '../../core/culture/CultureContext';
import { profileKey } from '../../core/culture/translations/cultureKeyHelpers';
import type { SecondFactorEnrolment } from '../../shared/api/contracts/auth/secondFactor';
import {
  SecondFactorError,
  useConfirmSecondFactorMutation,
  useRenewRecoveryCodesMutation,
  useSecondFactorStatusQuery,
  useStartSecondFactorMutation,
  useTurnSecondFactorOffMutation,
} from '../../shared/api/queries/secondFactor';
import { serverErrorText } from '../../shared/lib/serverErrorText';
import { AppButton, CreateEditModalShell, FormField, UiInput, UiPasswordInput } from '../../shared/ui';
import { QueryErrorPanel } from '../../shared/ui/QueryErrorPanel';
import { UiQrCode } from '../../shared/ui/UiQrCode';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../shared/ui/neutralTones';

const key = (suffix: string) => profileKey(`secondFactor.${suffix}`);

type Step =
  | { name: 'overview' }
  | { name: 'start' }
  | { name: 'scan'; enrolment: SecondFactorEnrolment }
  | { name: 'codes'; codes: string[] }
  | { name: 'renew' }
  | { name: 'turn-off' };

const INTRO_KEYS: Record<Step['name'], string> = {
  overview: 'intro',
  start: 'startIntro',
  scan: 'scan',
  codes: 'recoveryIntro',
  renew: 'renewIntro',
  'turn-off': 'turnOffIntro',
};

const SUBMIT_KEYS: Partial<Record<Step['name'], string>> = {
  start: 'start',
  scan: 'confirm',
  renew: 'renew',
  'turn-off': 'turnOff',
};

type ProfileSecondFactorModalProps = { open: boolean; onClose: () => void };

/** #327 — the user's own two-step sign-in: turn on, new recovery codes, turn off. */
const SecondFactorDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const t = useCultureT();
  const formId = useId();
  const status = useSecondFactorStatusQuery();
  const start = useStartSecondFactorMutation();
  const confirm = useConfirmSecondFactorMutation();
  const renew = useRenewRecoveryCodesMutation();
  const turnOff = useTurnSecondFactorOffMutation();
  const [step, setStep] = useState<Step>({ name: 'overview' });
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isBusy = start.isPending || confirm.isPending || renew.isPending || turnOff.isPending;
  const asksPassword = step.name === 'start' || step.name === 'turn-off';
  const asksCode = step.name === 'scan' || step.name === 'renew' || step.name === 'turn-off';
  const canSubmit = !isBusy && (!asksPassword || Boolean(password)) && (!asksCode || Boolean(otpCode.trim()));

  const goTo = (next: Step) => {
    setStep(next);
    setPassword('');
    setOtpCode('');
    setError(null);
    setCopied(false);
  };

  const runStep = async (): Promise<Step> => {
    if (step.name === 'start') return { name: 'scan', enrolment: await start.mutateAsync({ password }) };
    if (step.name === 'scan') return { name: 'codes', codes: (await confirm.mutateAsync({ otpCode })).recoveryCodes };
    if (step.name === 'renew') return { name: 'codes', codes: (await renew.mutateAsync({ otpCode })).recoveryCodes };
    if (step.name === 'turn-off') await turnOff.mutateAsync({ password, otpCode });
    return { name: 'overview' };
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setError(null);
    try {
      goTo(await runStep());
    } catch (cause) {
      setOtpCode('');
      setError((cause instanceof SecondFactorError && serverErrorText(cause.data, t)) || t(key('failed')));
    }
  };

  const copyCodes = async (codes: string[]) => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const submitKey = SUBMIT_KEYS[step.name];
  const isEnabled = status.data?.enabled === true;

  return (
    <CreateEditModalShell
      size="md"
      backdropClassName="z-[170]"
      ariaLabel={t(key('title'))}
      title={t(key('title'))}
      icon={<ShieldCheck />}
      onClose={onClose}
      // The recovery codes are shown once: only the button that says they are saved closes this step.
      closeDisabled={isBusy || step.name === 'codes'}
      footer={step.name === 'codes' ? (
        <AppButton intent="primary" onClick={() => goTo({ name: 'overview' })}>
          <Check className="h-3.5 w-3.5" aria-hidden />
          {t(key('saved'))}
        </AppButton>
      ) : (
        <>
          <AppButton intent="cancel" disabled={isBusy} onClick={step.name === 'overview' ? onClose : () => goTo({ name: 'overview' })}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t(profileKey(step.name === 'overview' ? 'actions.close' : 'actions.cancel'))}
          </AppButton>
          {submitKey ? (
            <AppButton intent={step.name === 'turn-off' ? 'destructive' : 'primary'} type="submit" form={formId} disabled={!canSubmit}>
              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ShieldCheck className="h-3.5 w-3.5" aria-hidden />}
              {t(key(submitKey))}
            </AppButton>
          ) : null}
        </>
      )}
    >
      <p className={`mb-3 text-xs ${TEXT_SECONDARY_CLASS}`}>{t(key(INTRO_KEYS[step.name]))}</p>

      {step.name === 'overview' ? (
        status.isLoading ? (
          <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-hidden />
        ) : status.isError ? (
          <QueryErrorPanel message={t(key('loadFailed'))} isRetrying={status.isFetching} onRetry={() => { void status.refetch(); }} />
        ) : (
          <div className="space-y-3">
            <p className={`flex items-center gap-2 text-xs font-semibold ${TEXT_STRONG_CLASS}`}>
              {isEnabled
                ? <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden />
                : <ShieldOff className={`h-4 w-4 ${TEXT_MUTED_CLASS}`} aria-hidden />}
              {t(key(isEnabled ? 'stateOn' : 'stateOff'))}
            </p>
            {isEnabled ? (
              <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
                {t(key('codesLeft'))} <bdi>{status.data?.recoveryCodesLeft}</bdi>
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {isEnabled ? (
                <>
                  <AppButton intent="secondary" size="sm" onClick={() => goTo({ name: 'renew' })}>
                    <KeyRound className="h-3.5 w-3.5" aria-hidden />
                    {t(key('renew'))}
                  </AppButton>
                  <AppButton intent="destructive-soft" size="sm" onClick={() => goTo({ name: 'turn-off' })}>
                    <ShieldOff className="h-3.5 w-3.5" aria-hidden />
                    {t(key('turnOff'))}
                  </AppButton>
                </>
              ) : (
                <AppButton intent="primary" size="sm" onClick={() => goTo({ name: 'start' })}>
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                  {t(key('start'))}
                </AppButton>
              )}
            </div>
          </div>
        )
      ) : null}

      {step.name === 'scan' ? (
        <div className="mb-3 flex flex-col items-center gap-2">
          <UiQrCode value={step.enrolment.otpauthUri} size={184} />
          <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t(key('manualKey'))}</p>
          <bdi dir="ltr" className={`select-all break-all text-center font-mono text-xs ${TEXT_STRONG_CLASS}`}>
            {step.enrolment.secret.replace(/(.{4})(?=.)/g, '$1 ')}
          </bdi>
        </div>
      ) : null}

      {step.name === 'codes' ? (
        <div className="space-y-3">
          <ul dir="ltr" aria-label={t(key('recoveryTitle'))} className={`grid grid-cols-1 gap-1 font-mono text-xs sm:grid-cols-2 ${TEXT_STRONG_CLASS}`}>
            {step.codes.map((code) => <li key={code} className="select-all">{code}</li>)}
          </ul>
          <AppButton intent="secondary" size="sm" onClick={() => void copyCodes(step.codes)}>
            {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
            {t(key(copied ? 'copied' : 'copy'))}
          </AppButton>
        </div>
      ) : null}

      {submitKey ? (
        <form id={formId} onSubmit={(event) => void handleSubmit(event)} className="space-y-3" noValidate>
          {asksPassword ? (
            <FormField label={t(profileKey('fields.currentPassword'))}>
              <UiPasswordInput
                size="md"
                autoFocus
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                ariaLabel={t(profileKey('fields.currentPassword'))}
              />
            </FormField>
          ) : null}
          {asksCode ? (
            <FormField label={t(key(step.name === 'scan' ? 'code' : 'codeOrRecovery'))}>
              <UiInput
                size="md"
                autoFocus={!asksPassword}
                autoComplete="one-time-code"
                autoDir={false}
                aiAssist={false}
                value={otpCode}
                onChange={(event) => setOtpCode(event.target.value)}
                ariaLabel={t(key(step.name === 'scan' ? 'code' : 'codeOrRecovery'))}
              />
            </FormField>
          ) : null}
          {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
        </form>
      ) : null}
    </CreateEditModalShell>
  );
};

export const ProfileSecondFactorModal: React.FC<ProfileSecondFactorModalProps> = ({ open, onClose }) => (
  open ? <SecondFactorDialog onClose={onClose} /> : null
);
