import React from 'react';
import { CheckCircle2, Fingerprint, Loader2, Plug, Save } from 'lucide-react';
import type { IdentityProviderConfig } from '../../../../shared/api/contracts/auth/identityProviders';
import { buildDefaultIdentityProviderRedirectUri } from './constants';
import { cn } from '../../../../lib/utils';
import { AppButton, CreateEditModalShell, FeatureToggleField, FormSection } from '../../../../shared/ui';
import { UiInput } from '../../../../shared/ui/HeroFieldControls';
import { BORDER_DEFAULT_CLASS } from '../../../../shared/ui/neutralTones';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS,
  SETTINGS_FORM_GROUP_BODY_STACK_CLASS,
  SettingsDisabledFieldset,
  SettingsField,
} from '../form/SettingsFormPrimitives';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  isolateText,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';

export type IdentityProviderTestResult = { ok: boolean; text: string };

const TOP_BAND_CLASS = cn('border-b bg-slate-50/80 px-[15px] py-3', BORDER_DEFAULT_CLASS);

type Props = {
  open: boolean;
  mode: 'create' | 'edit';
  form: IdentityProviderConfig;
  formError: string;
  isSaving: boolean;
  isTesting?: boolean;
  /** Outcome of the last connection test, shown in the dialog. */
  testResult?: IdentityProviderTestResult | null;
  onClose: () => void;
  onChange: (next: IdentityProviderConfig) => void;
  onSave: () => void;
  onTest?: () => void;
};

export const IdentityProviderFormModal: React.FC<Props> = ({
  open,
  mode,
  form,
  formError,
  isSaving,
  isTesting = false,
  testResult = null,
  onClose,
  onChange,
  onSave,
  onTest,
}) => {
  const t = useSettingsFormT();
  if (!open) return null;

  const fieldsDisabled = !form.enabled;
  const showIssuerUrl = form.kind === 'microsoft-oauth' || form.kind === 'oidc-generic';
  const issuerHint = form.kind === 'microsoft-oauth'
    ? t('settings.forms.identity.form.issuerHintMicrosoft', { url: isolateText('https://login.microsoftonline.com/00000000-0000-0000-0000-000000000000/v2.0') })
    : t('settings.forms.identity.form.issuerHintOidc', { url: isolateText('https://your-org.okta.com/oauth2/default') });
  const redirectHint = form.id.trim()
    ? t('settings.forms.identity.form.redirectHint', { url: isolateText(buildDefaultIdentityProviderRedirectUri(form.id.trim())) })
    : undefined;
  const title = t('settings.forms.identity.form.title', { name: isolateText(form.label || t('settings.forms.identity.form.unnamed')) });

  const update = <K extends keyof IdentityProviderConfig>(key: K, value: IdentityProviderConfig[K]) => {
    onChange({ ...form, [key]: value });
  };

  return (
    <CreateEditModalShell
      size="2xl"
      title={<SettingsDialogTitle icon={<Fingerprint className="h-4 w-4 text-indigo-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(isSaving, onClose)}
      onBackdropClick={isSaving ? undefined : onClose}
      footer={(
        <>
          {mode === 'edit' && onTest ? (
            <AppButton
              intent="utility"
              size="sm"
              className="me-auto"
              onClick={onTest}
              disabled={isSaving || isTesting || fieldsDisabled}
              aria-busy={isTesting || undefined}
            >
              {isTesting
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                : <Plug className="h-3.5 w-3.5" aria-hidden />}
              {t(isTesting ? 'settings.dialog.testing' : 'actions.testConnection')}
            </AppButton>
          ) : null}
          <SettingsDialogCancelButton onClick={onClose} disabled={isSaving} />
          <SettingsDialogSubmitButton
            onClick={onSave}
            isBusy={isSaving}
            icon={<Save className="h-3.5 w-3.5" aria-hidden />}
            label={t('actions.save')}
          />
        </>
      )}
    >
      <div className={SETTINGS_FORM_GROUP_BODY_STACK_CLASS}>
        <div className="-mx-[15px] -mt-[15px] flex flex-col">
          <section className={TOP_BAND_CLASS}>
            <FeatureToggleField
              id="identity-provider-enabled"
              checked={form.enabled}
              onChange={(checked) => update('enabled', checked)}
              title={t('settings.ui.enabled')}
              description={t('settings.forms.identity.form.enabledHint')}
            />
          </section>

          <section className={cn(TOP_BAND_CLASS, fieldsDisabled && 'opacity-60')}>
            <FeatureToggleField
              id="identity-provider-auto-provision"
              checked={form.autoProvision}
              disabled={fieldsDisabled}
              onChange={(checked) => update('autoProvision', checked)}
              title={t('settings.forms.identity.form.autoProvision')}
              description={t('settings.forms.identity.form.autoProvisionHint')}
            />
          </section>
        </div>

        <SettingsDialogError message={formError} />
        {testResult?.ok ? (
          <p role="status" className="flex items-start gap-1.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            <bdi>{testResult.text}</bdi>
          </p>
        ) : <SettingsDialogError message={testResult?.text} />}

        <FormSection
          title={t('settings.forms.identity.form.credentials')}
          hint={t('settings.forms.identity.form.credentialsHint')}
        >
          <SettingsDisabledFieldset disabled={fieldsDisabled}>
            <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
              <SettingsField label={t('columns.common.label')}>
                <UiInput size="sm" className={SETTINGS_CONTROL_CLASS} ariaLabel={t('columns.common.label')} value={form.label} onChange={(event) => update('label', event.target.value)} />
              </SettingsField>
              <SettingsField
                label={t('settings.forms.identity.form.defaultRole')}
                labelInfo={t('settings.forms.identity.form.defaultRoleHint')}
              >
                <UiInput
                  dir="ltr"
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  autoDir={false}
                  ariaLabel={t('settings.forms.identity.form.defaultRole')}
                  value={form.defaultRoleId ?? ''}
                  onChange={(event) => update('defaultRoleId', event.target.value)}
                />
              </SettingsField>
              <SettingsField label={t('settings.forms.identity.form.clientId')}>
                <UiInput dir="ltr" size="sm" className={SETTINGS_CONTROL_CLASS} autoDir={false} ariaLabel={t('settings.forms.identity.form.clientId')} value={form.clientId ?? ''} onChange={(event) => update('clientId', event.target.value)} />
              </SettingsField>
              <SettingsField
                label={t('settings.forms.identity.form.clientSecret')}
                labelInfo={mode === 'edit' ? t('settings.forms.identity.form.clientSecretKeep') : undefined}
              >
                <UiInput
                  dir={form.clientSecret ? 'ltr' : undefined}
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  type="password"
                  value={form.clientSecret ?? ''}
                  ariaLabel={t('settings.forms.identity.form.clientSecret')}
                  autoComplete="off"
                  placeholder={mode === 'edit' ? t('settings.forms.identity.form.clientSecretKeep') : ''}
                  onChange={(event) => update('clientSecret', event.target.value)}
                />
              </SettingsField>
            </div>

            <SettingsField label={t('settings.forms.identity.form.redirectUri')} hint={redirectHint} labelBand={false}>
              <UiInput
                dir="ltr"
                size="sm"
                className={SETTINGS_CONTROL_CLASS}
                autoDir={false}
                ariaLabel={t('settings.forms.identity.form.redirectUri')}
                value={form.redirectUri ?? ''}
                onChange={(event) => update('redirectUri', event.target.value)}
              />
            </SettingsField>

            {showIssuerUrl ? (
              <SettingsField label={t('settings.forms.identity.form.issuerUrl')} hint={issuerHint} labelBand={false}>
                <UiInput
                  dir="ltr"
                  size="sm"
                  className={SETTINGS_CONTROL_CLASS}
                  autoDir={false}
                  ariaLabel={t('settings.forms.identity.form.issuerUrl')}
                  value={form.issuerUrl ?? ''}
                  onChange={(event) => update('issuerUrl', event.target.value)}
                />
              </SettingsField>
            ) : null}
          </SettingsDisabledFieldset>
        </FormSection>
      </div>
    </CreateEditModalShell>
  );
};
