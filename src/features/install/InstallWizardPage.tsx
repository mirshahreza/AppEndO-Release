import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Rocket,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  AppButton,
  AppToast,
  FeatureToggleField,
  FormField,
  FormSection,
  QueryErrorPanel,
  StepWizardShell,
  UiCheckboxChoice,
  UiInput,
  UiOptionCardGroup,
  UiPasswordInput,
  type UiOptionCardIcon,
} from '../../shared/ui';
import { NODE_CAPABILITY_ORDER } from '../../shared/nodeCapabilities';
import { APP_SURFACE_BOX_TONE_CLASS } from '../../shared/ui/surfaceClasses';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../shared/ui/neutralTones';
import { useViewportTier } from '../../shared/lib/useViewportTier';
import type { CacheDriver } from '../../shared/api/contracts/cache/types';
import { smtpEncryptionTitleKey } from '../../shared/api/contracts/settings/smtpEncryption';
import { INSTALL_COMPLETE_REDIRECT_PATH } from '../../shared/api/contracts/install/types';
import type { ControlPlaneProviderId } from '../../shared/api/contracts/install/controlPlaneProviders';
import { isSqlServerNamedInstanceHost } from '../../shared/lib/sqlServerAddress';
import { useCultureT } from '../../core/culture/CultureContext';
import { installKey } from '../../core/culture/translations/cultureKeyHelpers';
import { useInstallWizard, type InstallStepError } from './hooks/useInstallWizard';
import { InstallAdminStepFields } from './InstallAdminStepFields';
import { InstallEmailStepFields } from './InstallEmailStepFields';
import { InstallDatabaseProviderIcon } from '../../shared/install/InstallDatabaseProviderIcon';
import {
  InstallFormField,
} from './components/InstallFormField';
import { InstallProgressDialog } from './InstallProgressDialog';
import { InstallWizardPageShell } from './InstallWizardPageShell';
import { getInstallAdminExistingAccountMessage } from './installWizardI18n';
import {
  INSTALL_CACHE_MODE_VISUAL,
  INSTALL_CAPABILITY_VISUAL,
  INSTALL_TOPOLOGY_MODE_VISUAL,
  type InstallTopologyMode,
} from '../../shared/install/installWizardSteps';
import { installWizardFieldProps } from './installWizardFieldErrors';

const INSTALL_DATABASE_PROVIDER_ICONS: Record<ControlPlaneProviderId, UiOptionCardIcon> = {
  postgresql: ({ className }) => <InstallDatabaseProviderIcon provider="postgresql" className={className} />,
  mysql: ({ className }) => <InstallDatabaseProviderIcon provider="mysql" className={className} />,
  sqlserver: ({ className }) => <InstallDatabaseProviderIcon provider="sqlserver" className={className} />,
  sqlite: ({ className }) => <InstallDatabaseProviderIcon provider="sqlite" className={className} />,
};

/** There is nothing to go back to on the first step, so its Cancel is hidden; the footer keeps its layout. */
const HIDDEN_FIRST_CANCEL_CLASS = '[&_[data-step-wizard-nav=prev]]:invisible';

export const InstallWizardPage: React.FC = () => {
  const t = useCultureT();
  const wizard = useInstallWizard();
  const isPhone = useViewportTier() === 'phone';
  const cardColumns = isPhone ? 1 : 2;
  const installProgressActive = wizard.installProgress != null;

  const progressDialog = (
    <InstallProgressDialog
      progress={wizard.installProgress}
      onClose={wizard.dismissInstallProgress}
      onGoHome={wizard.goHomeAfterInstall}
    />
  );

  if (wizard.statusQuery.isLoading && !installProgressActive) {
    return (
      <InstallWizardPageShell showLogo={false}>
        {progressDialog}
        <div className="flex flex-col items-center gap-3 p-6" role="status">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-500" aria-hidden />
          <p className={cn('text-sm', TEXT_SECONDARY_CLASS)}>{t(installKey('status.loading'))}</p>
        </div>
      </InstallWizardPageShell>
    );
  }

  // A refused reply has a body but no install state; going on without it could install over a finished setup.
  if (!wizard.statusQuery.data?.install && !installProgressActive) {
    return (
      <InstallWizardPageShell>
        {progressDialog}
        <QueryErrorPanel
          message={t(installKey('status.loadFailed'))}
          onRetry={() => void wizard.statusQuery.refetch()}
          isRetrying={wizard.statusQuery.isFetching}
        />
      </InstallWizardPageShell>
    );
  }

  const installCompleted = wizard.statusQuery.data?.install?.completed;

  if (installCompleted && !installProgressActive) {
    return (
      <InstallWizardPageShell>
        {progressDialog}
        <div className="flex flex-col items-center gap-4 p-6 text-center">
          <CheckCircle2 className="h-12 w-12 text-emerald-500" aria-hidden />
          <h1 className={cn('text-lg font-semibold', TEXT_STRONG_CLASS)}>{t(installKey('alreadyComplete'))}</h1>
          <AppButton intent="primary" onClick={() => window.location.assign(INSTALL_COMPLETE_REDIRECT_PATH)}>
            {t(installKey('openStudio'))}
          </AppButton>
        </div>
      </InstallWizardPageShell>
    );
  }

  const renderStepBody = () => {
    switch (wizard.currentStepId) {
      case 'welcome':
        return (
          <div className={cn('space-y-4 text-sm', TEXT_SECONDARY_CLASS)}>
            <p className="leading-relaxed">{t(installKey('welcome.intro'))}</p>
            <ul className="list-disc space-y-2 ps-5">
              <li>{t(installKey('welcome.bullet1'))}</li>
              <li>{t(installKey('welcome.bullet2'))}</li>
              <li>{t(installKey('welcome.bullet3'))}</li>
            </ul>
          </div>
        );
      case 'database': {
        const isSqlite = wizard.databaseForm.provider === 'sqlite';
        const isSqlServer = wizard.databaseForm.provider === 'sqlserver';
        const isSqlServerNamedInstance = isSqlServer && isSqlServerNamedInstanceHost(wizard.databaseForm.host);
        const dbErrors = wizard.databaseFieldErrors;
        return (
          <div className="flex flex-col gap-1">
            <FormSection title={t(installKey('database.section.provider'))}>
              <FormField label={t(installKey('database.controlPlaneDatabase'))}>
                <UiOptionCardGroup
                  value={wizard.databaseForm.provider}
                  onChange={(value) => wizard.setDatabaseProvider(value as ControlPlaneProviderId)}
                  ariaLabel={t(installKey('database.providerAria'))}
                  columns={4}
                  density="compact"
                  accentClassName="border-cyan-300 bg-cyan-50/50"
                  accentIconClassName="text-cyan-700"
                  options={wizard.controlPlaneProviderOptions.map((option) => ({
                    value: option.id,
                    title: option.label,
                    icon: INSTALL_DATABASE_PROVIDER_ICONS[option.id],
                  }))}
                />
              </FormField>
              <p className={cn('ps-[4px] text-xs leading-relaxed', TEXT_MUTED_CLASS)}>
                {t(installKey(`database.provider.${wizard.databaseForm.provider}.description`))}
              </p>
            </FormSection>
            <FormSection title={t(installKey('database.section.schemaSetup'))} divided>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FeatureToggleField
                  id="install-override-existing"
                  checked={wizard.overrideExistingObjects}
                  onChange={(checked) => wizard.setOverrideExisting(checked)}
                  title={t(installKey('database.overrideExisting'))}
                  description={t(installKey('database.overrideExistingHint'))}
                  descriptionClassName={wizard.overrideExistingObjects ? 'font-semibold text-rose-600' : undefined}
                />
                <FeatureToggleField
                  id="install-seed-sample-data"
                  checked={wizard.seedSampleData}
                  onChange={(checked) => wizard.setSeedSampleData(checked)}
                  title={t(installKey('database.seedSampleData'))}
                  description={t(installKey('database.seedSampleDataHint'))}
                />
              </div>
            </FormSection>
            <FormSection
              title={t(installKey('database.section.connection'))}
              divided
              headerExtra={(
                <AppButton
                  intent="secondary"
                  onClick={() => void wizard.testDatabaseConnection()}
                  disabled={wizard.isBusy}
                >
                  {wizard.isTestingDatabase ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      {t(installKey('database.testing'))}
                    </>
                  ) : (
                    t(installKey('database.testConnection'))
                  )}
                </AppButton>
              )}
            >
              <div className="flex flex-col gap-3">
                {isSqlite ? (
                  <>
                    <p className="ps-[4px] text-xs leading-relaxed text-amber-800">
                      {t(installKey('database.sqliteWarning'))}
                    </p>
                    <FormField label={t(installKey('database.sqlitePath'))} required {...installWizardFieldProps(dbErrors.database)}>
                      <UiInput
                        value={wizard.databaseForm.database}
                        onChange={(e) => wizard.setDatabaseForm((prev) => ({ ...prev, database: e.target.value }))}
                        ariaLabel={t(installKey('database.sqlitePathAria'))}
                        dir="ltr"
                        placeholder={t(installKey('database.sqlitePathPlaceholder'))}
                      />
                    </FormField>
                    <p className={cn('ps-[4px] text-xs leading-relaxed', TEXT_MUTED_CLASS)}>
                      {t(installKey('database.sqlitePathHint'))}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex flex-col gap-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_5.5rem_minmax(0,1fr)]">
                        <FormField label={t(installKey('database.host'))} required {...installWizardFieldProps(dbErrors.host)}>
                          <UiInput
                            value={wizard.databaseForm.host}
                            onChange={(e) => wizard.setDatabaseHost(e.target.value)}
                            ariaLabel={t(installKey('database.hostAria'))}
                            dir="ltr"
                          />
                        </FormField>
                        <FormField
                          label={t(installKey('database.port'))}
                          required={!isSqlServerNamedInstance}
                          {...installWizardFieldProps(dbErrors.port)}
                        >
                          <UiInput
                            type="number"
                            value={isSqlServerNamedInstance ? '' : wizard.databaseForm.port}
                            onChange={(e) => wizard.setDatabaseForm((prev) => ({ ...prev, port: Number(e.target.value || 0) }))}
                            ariaLabel={t(installKey('database.portAria'))}
                            disabled={isSqlServerNamedInstance}
                          />
                        </FormField>
                        <FormField label={t(installKey('database.database'))} required {...installWizardFieldProps(dbErrors.database)}>
                          <UiInput
                            value={wizard.databaseForm.database}
                            onChange={(e) => wizard.setDatabaseForm((prev) => ({ ...prev, database: e.target.value }))}
                            ariaLabel={t(installKey('database.databaseAria'))}
                            dir="ltr"
                          />
                        </FormField>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <FormField label={t(installKey('database.username'))} required {...installWizardFieldProps(dbErrors.username)}>
                          <UiInput
                            value={wizard.databaseForm.username}
                            onChange={(e) => wizard.setDatabaseForm((prev) => ({ ...prev, username: e.target.value }))}
                            ariaLabel={t(installKey('database.usernameAria'))}
                            dir="ltr"
                          />
                        </FormField>
                        <FormField label={t(installKey('database.password'))}>
                          <UiPasswordInput
                            value={wizard.databaseForm.password}
                            onChange={(e) => wizard.setDatabaseForm((prev) => ({ ...prev, password: e.target.value }))}
                            ariaLabel={t(installKey('database.passwordAria'))}
                          />
                        </FormField>
                      </div>
                    </div>
                    {isSqlServer ? (
                      <div className="flex flex-wrap items-center gap-4">
                        <UiCheckboxChoice
                          id="install-db-encrypt"
                          checked={wizard.databaseForm.encrypt !== false}
                          onChange={(checked) => wizard.setDatabaseForm((prev) => ({ ...prev, encrypt: checked }))}
                          className="!w-auto"
                        >
                          {t(installKey('database.encryptConnection'))}
                        </UiCheckboxChoice>
                        <UiCheckboxChoice
                          id="install-db-trust-cert"
                          checked={wizard.databaseForm.trustServerCertificate !== false}
                          onChange={(checked) => wizard.setDatabaseForm((prev) => ({ ...prev, trustServerCertificate: checked }))}
                          className="!w-auto"
                        >
                          {t(installKey('database.trustServerCertificate'))}
                        </UiCheckboxChoice>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </FormSection>
          </div>
        );
      }
      case 'cache': {
        const cacheErrors = wizard.cacheFieldErrors;
        return (
          <div className="space-y-4">
            <p className={cn('ps-[4px] text-xs leading-relaxed', TEXT_MUTED_CLASS)}>
              {t(installKey('cache.intro'))}
            </p>
            <UiOptionCardGroup
              value={wizard.cacheDriver}
              onChange={(value) => wizard.setCacheDriver(value as CacheDriver)}
              ariaLabel={t(installKey('steps.cache.title'))}
              columns={cardColumns}
              options={wizard.cacheModeOptions.map((option) => ({
                value: option.id,
                title: option.title,
                description: option.descriptionLines.join('\n'),
                icon: INSTALL_CACHE_MODE_VISUAL[option.id].icon,
                tone: INSTALL_CACHE_MODE_VISUAL[option.id].tone,
              }))}
            />
            {wizard.cacheDriver === 'redis' ? (
              <FormSection
                title={t(installKey('cache.redisConnection'))}
                headerExtra={(
                  <AppButton
                    intent="secondary"
                    onClick={() => void wizard.testRedisConnection()}
                    disabled={wizard.isBusy}
                  >
                    {wizard.isTestingRedis ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                        {t(installKey('database.testing'))}
                      </>
                    ) : (
                      t(installKey('database.testConnection'))
                    )}
                  </AppButton>
                )}
              >
                <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_minmax(0,1fr)]">
                  <FormField className="col-span-2 sm:col-span-1" label={t(installKey('database.host'))} required {...installWizardFieldProps(cacheErrors.host)}>
                    <UiInput
                      value={wizard.redisForm.host}
                      onChange={(e) => wizard.setRedisForm((prev) => ({ ...prev, host: e.target.value }))}
                      ariaLabel={t(installKey('cache.hostAria'))}
                      dir="ltr"
                    />
                  </FormField>
                  <FormField label={t(installKey('database.port'))} required {...installWizardFieldProps(cacheErrors.port)}>
                    <UiInput
                      type="number"
                      value={wizard.redisForm.port}
                      onChange={(e) => wizard.setRedisForm((prev) => ({ ...prev, port: Number(e.target.value || 0) }))}
                      ariaLabel={t(installKey('cache.portAria'))}
                    />
                  </FormField>
                  <FormField label={t(installKey('cache.dbIndex'))}>
                    <UiInput
                      type="number"
                      value={wizard.redisForm.dbIndex ?? 0}
                      onChange={(e) => wizard.setRedisForm((prev) => ({ ...prev, dbIndex: Number(e.target.value || 0) }))}
                      ariaLabel={t(installKey('cache.dbIndexAria'))}
                    />
                  </FormField>
                  <FormField label={t(installKey('cache.passwordOptional'))} className="col-span-2 min-w-0 sm:col-span-1">
                    <UiPasswordInput
                      value={wizard.redisForm.password ?? ''}
                      onChange={(e) => wizard.setRedisForm((prev) => ({ ...prev, password: e.target.value }))}
                      ariaLabel={t(installKey('cache.passwordAria'))}
                    />
                  </FormField>
                </div>
              </FormSection>
            ) : null}
          </div>
        );
      }
      case 'email':
        return (
          <InstallEmailStepFields
            emailForm={wizard.emailForm}
            emailFieldErrors={wizard.emailFieldErrors}
            installServerWarning={wizard.installServerWarning}
            isBusy={wizard.isBusy}
            isTestingEmail={wizard.isTestingEmail}
            onTestEmailConnection={wizard.testEmailConnection}
            onFromEmailChange={wizard.setEmailFromEmail}
            onFromNameChange={wizard.setEmailFromName}
            onSmtpHostChange={wizard.setEmailSmtpHost}
            onEmailFormChange={wizard.setEmailForm}
            onSmtpUserChange={wizard.setEmailSmtpUser}
          />
        );
      case 'admin':
        return (
          <InstallAdminStepFields
            fieldsDisabled={!wizard.adminStepEnabled}
            fieldErrors={wizard.adminFieldErrors}
            values={{
              username: wizard.adminUsername,
              email: wizard.adminEmail,
              password: wizard.adminPassword,
              confirmPassword: wizard.adminConfirmPassword,
              firstName: wizard.adminFirstName,
              lastName: wizard.adminLastName,
              phone: wizard.adminPhone,
              profileImageBody: wizard.adminProfileImageBody,
              profileImageBodyXs: wizard.adminProfileImageBodyXs,
              profileImageMime: wizard.adminProfileImageMime,
            }}
            onUsernameChange={wizard.setAdminUsername}
            onEmailChange={wizard.setAdminEmail}
            onPasswordChange={wizard.setAdminPassword}
            onConfirmPasswordChange={wizard.setAdminConfirmPassword}
            onFirstNameChange={wizard.setAdminFirstName}
            onLastNameChange={wizard.setAdminLastName}
            onPhoneChange={wizard.setAdminPhone}
            onProfileImageChange={wizard.setAdminProfileImage}
            onImageReadError={wizard.handleAdminImageReadError}
          />
        );
      case 'capabilities':
        return (
          <div className="space-y-3">
            <p className={cn('ps-[4px] text-xs leading-relaxed', TEXT_MUTED_CLASS)}>
              {t(installKey('capabilities.intro'))}
            </p>
            <UiOptionCardGroup
              value={wizard.topologyMode}
              onChange={(value) => wizard.setTopologyMode(value as InstallTopologyMode)}
              ariaLabel={t(installKey('summary.topology'))}
              columns={cardColumns}
              density="compact"
              accentClassName="border-emerald-300 bg-emerald-50/50"
              accentIconClassName="text-emerald-700"
              options={wizard.topologyModeOptions.map((option) => ({
                value: option.id,
                title: option.title,
                description: option.description,
                icon: INSTALL_TOPOLOGY_MODE_VISUAL[option.id].icon,
              }))}
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {wizard.capabilityOptions.map((option) => {
                const checked = wizard.capabilities.includes(option.id);
                const visual = INSTALL_CAPABILITY_VISUAL[option.id];
                const tokens = APP_SURFACE_BOX_TONE_CLASS[visual.tone];
                const OptionIcon = visual.icon;
                const capabilityLocked = wizard.isSingleNodeTopology;
                return (
                  <div
                    key={option.id}
                    className={cn(
                      'min-w-0 rounded-lg border px-2.5 py-2 transition-colors',
                      capabilityLocked
                        ? cn(BORDER_DEFAULT_CLASS, 'opacity-80')
                        : checked
                          ? cn(tokens.shell, tokens.strip)
                          : cn(BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS),
                    )}
                  >
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <div className="flex min-w-0 items-start gap-2">
                        <span
                          className={cn(
                            'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md',
                            !capabilityLocked && !checked && tokens.strip,
                          )}
                        >
                          <OptionIcon
                            className={cn(
                              'h-3.5 w-3.5',
                              capabilityLocked ? TEXT_SUBTLE_CLASS : tokens.title,
                            )}
                            aria-hidden
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <UiCheckboxChoice
                            id={`install-capability-${option.id}`}
                            checked={checked}
                            disabled={capabilityLocked}
                            onChange={(nextChecked) => wizard.toggleCapability(option.id, nextChecked)}
                          >
                            <span
                              className={cn(
                                'text-xs font-semibold leading-tight',
                                capabilityLocked
                                  ? TEXT_SECONDARY_CLASS
                                  : checked
                                    ? tokens.title
                                    : TEXT_STRONG_CLASS,
                              )}
                            >
                              {option.title}
                              {option.singleton ? (
                                <span
                                  className={cn(
                                    'block text-xs font-normal',
                                    capabilityLocked ? TEXT_MUTED_CLASS : 'text-amber-700',
                                  )}
                                >
                                  {t(installKey('capabilities.onePerDeployment'))}
                                </span>
                              ) : null}
                            </span>
                          </UiCheckboxChoice>
                        </div>
                      </div>
                      <div
                        className={cn('space-y-1 ps-[4px]', TEXT_MUTED_CLASS)}
                      >
                        {option.descriptionLines.map((line) => (
                          <p key={line} className="text-xs leading-snug">
                            {line}
                          </p>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <InstallFormField label={t(installKey('capabilities.nodeName'))} required {...installWizardFieldProps(wizard.capabilitiesFieldErrors.nodeName)}>
              <UiInput
                value={wizard.nodeName}
                onChange={(e) => wizard.setNodeName(e.target.value)}
                ariaLabel={t(installKey('capabilities.nodeNameAria'))}
              />
            </InstallFormField>
          </div>
        );
      case 'summary': {
        const topologyModeLabel = wizard.topologyModeOptions.find((o) => o.id === wizard.topologyMode)?.title ?? wizard.topologyMode;
        const capabilityLabels = NODE_CAPABILITY_ORDER
          .filter((id) => wizard.capabilities.includes(id))
          .map((id) => wizard.capabilityOptions.find((o) => o.id === id)?.title ?? id)
          .join(' · ');
        const cacheModeLabel = wizard.cacheModeOptions.find((o) => o.id === wizard.cacheDriver)?.title ?? wizard.cacheDriver;
        const databaseHostLabel = wizard.databaseForm.provider === 'sqlserver'
          && isSqlServerNamedInstanceHost(wizard.databaseForm.host)
          ? wizard.databaseForm.host
          : `${wizard.databaseForm.host}:${wizard.databaseForm.port}`;

        return (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <CompactSummaryCard title={t(installKey('summary.topology'))} rows={[
                { label: t(installKey('summary.mode')), value: topologyModeLabel },
                { label: t(installKey('summary.node')), value: wizard.nodeName },
                { label: t(installKey('summary.caps')), value: capabilityLabels },
              ]}
              />
              <CompactSummaryCard title={t(installKey('summary.database'))} rows={
                wizard.databaseForm.provider === 'sqlite'
                  ? [
                    { label: t(installKey('database.sqlitePath')), value: wizard.databaseForm.database },
                    { label: t(installKey('summary.schema')), value: wizard.overrideExistingObjects ? t(installKey('summary.schemaReplace')) : t(installKey('summary.schemaKeep')) },
                    { label: t(installKey('summary.samples')), value: wizard.seedSampleData ? t(installKey('summary.yes')) : t(installKey('summary.no')) },
                  ]
                  : [
                    { label: t(installKey('summary.host')), value: databaseHostLabel },
                    { label: t(installKey('summary.db')), value: wizard.databaseForm.database },
                    { label: t(installKey('summary.user')), value: wizard.databaseForm.username },
                    { label: t(installKey('summary.schema')), value: wizard.overrideExistingObjects ? t(installKey('summary.schemaReplace')) : t(installKey('summary.schemaKeep')) },
                    { label: t(installKey('summary.samples')), value: wizard.seedSampleData ? t(installKey('summary.yes')) : t(installKey('summary.no')) },
                  ]
              }
              />
              <CompactSummaryCard
                title={t(installKey('summary.cache'))}
                rows={
                  wizard.cacheDriver === 'redis'
                    ? [
                      { label: t(installKey('summary.driver')), value: cacheModeLabel },
                      { label: t(installKey('summary.host')), value: `${wizard.redisForm.host}:${wizard.redisForm.port}` },
                      { label: t(installKey('cache.dbIndex')), value: String(wizard.redisForm.dbIndex ?? 0) },
                    ]
                    : [{ label: t(installKey('summary.driver')), value: cacheModeLabel }]
                }
              />
              <CompactSummaryCard
                title={t(installKey('summary.admin'))}
                rows={
                  wizard.adminStepEnabled
                    ? [
                      { label: t(installKey('admin.username')), value: wizard.adminUsername },
                      { label: t(installKey('admin.email')), value: wizard.adminEmail },
                      ...(wizard.adminFirstName.trim() ? [{ label: t(installKey('summary.first')), value: wizard.adminFirstName.trim() }] : []),
                      ...(wizard.adminLastName.trim() ? [{ label: t(installKey('summary.last')), value: wizard.adminLastName.trim() }] : []),
                      ...(wizard.adminPhone.trim() ? [{ label: t(installKey('summary.phone')), value: wizard.adminPhone.trim() }] : []),
                      ...(wizard.adminProfileImageBody ? [{ label: t(installKey('summary.photo')), value: t(installKey('summary.yes')) }] : []),
                    ]
                    : [{ label: t(installKey('summary.account')), value: getInstallAdminExistingAccountMessage(t) }]
                }
              />
              <CompactSummaryCard title={t(installKey('summary.email'))} warning={wizard.emailConnectionTested ? null : t(installKey('summary.emailWarning'))} rows={[
                { label: t(installKey('summary.smtp')), value: `${wizard.emailForm.smtpHost}:${wizard.emailForm.smtpPort}` },
                { label: t(installKey('summary.user')), value: wizard.emailForm.smtpUser },
                { label: t(installKey('summary.from')), value: wizard.emailForm.smtpFromEmail },
                { label: t(installKey('summary.enc')), value: t(smtpEncryptionTitleKey(wizard.emailForm.smtpSecure)) },
                { label: t(installKey('summary.smtpTest')), value: wizard.emailConnectionTested ? t(installKey('summary.verified')) : t(installKey('summary.notTested')) },
              ]}
              />
            </div>
        );
      }
      default:
        return null;
    }
  };

  return (
    <InstallWizardPageShell>
      {progressDialog}
      {wizard.toast ? <AppToast type={wizard.toast.type} text={wizard.toast.text} /> : null}
      {wizard.installServerWarning ? (
        <div role="alert" className="mb-3 w-full max-w-3xl bg-amber-50 px-4 py-3 text-sm text-amber-900 md:mb-4 md:rounded-xl">
          {wizard.installServerWarning}
        </div>
      ) : null}
      <div className="install-wizard-elevated flex h-full min-h-0 w-full max-w-3xl flex-1 flex-col md:h-auto md:flex-none">
        <StepWizardShell
          embedded
          size="3xl"
          title={t(installKey('title'))}
          titleIcon={Rocket}
          subtitle={isPhone ? wizard.wizardSteps[wizard.stepIndex]?.title : t(installKey('subtitle'))}
          showStepLabels={!isPhone}
          steps={wizard.wizardSteps}
          step={wizard.stepIndex}
          onStepChange={wizard.setStepIndex}
          onClose={() => undefined}
          closeDisabled
          isBusy={wizard.isBusy}
          showCloseButton={false}
          footerClassName={wizard.stepIndex === 0 ? HIDDEN_FIRST_CANCEL_CLASS : undefined}
          shellOrbitBorder
          shellOrbitCometCount={4}
          shellOrbitTailLength={80}
          shellOrbitBorderWidth={0.7}
          shellOrbitGlowBlur={3}
          canMovePrev={wizard.stepIndex > 0 && !wizard.isBusy}
          canMoveNext={!wizard.isLastStep && !wizard.isBusy && wizard.canProceedFromCurrentStep}
          canActivateStep={wizard.canActivateStep}
          onNext={() => wizard.handleNext()}
          finalStepAction={wizard.isLastStep ? {
            label: wizard.isBusy ? t(installKey('installing')) : t(installKey('completeInstall')),
            icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />,
            onClick: () => void wizard.finishInstall(),
            disabled: wizard.isBusy,
          } : undefined}
          shellClassName="flex-1 h-full min-h-0 max-h-none rounded-none md:h-[calc(52rem-130px)] md:max-h-[min(calc(52rem-130px),calc(100dvh-5rem))] md:flex-none md:rounded-xl lg:max-h-[calc(52rem-130px)]"
          bodyInnerClassName="min-h-0"
          stepIndicatorsClassName="overflow-x-auto"
          onBackdropClick={() => undefined}
        >
          {wizard.stepError ? <InstallStepErrorNotice error={wizard.stepError} /> : null}
          {renderStepBody()}
        </StepWizardShell>
      </div>
    </InstallWizardPageShell>
  );
};

type SummaryRow = { label: string; value: string };

const CompactSummaryCard: React.FC<{
  title: string;
  rows: SummaryRow[];
  /** Shown under the rows. */
  warning?: string | null;
}> = ({ title, rows, warning = null }) => (
  <section className={cn('min-w-0 rounded-lg border px-2.5 py-2', BORDER_DEFAULT_CLASS)}>
    <h3
      className={cn(
        'mb-1.5 flex items-center gap-1.5 text-xs font-semibold',
        warning ? 'text-amber-700' : TEXT_STRONG_CLASS,
      )}
    >
      <span className="h-2.5 w-0.5 shrink-0 rounded-full bg-slate-400" aria-hidden />
      {title}
      {warning ? <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden /> : null}
    </h3>
    <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-0.5 text-xs leading-snug">
      {rows.map((row) => (
        <React.Fragment key={row.label}>
          <dt className={TEXT_MUTED_CLASS}>{row.label}</dt>
          <dd className={cn('min-w-0 break-words', TEXT_DEFAULT_CLASS)}>
            <bdi>{row.value}</bdi>
          </dd>
        </React.Fragment>
      ))}
    </dl>
    {warning ? <p className="mt-1.5 text-xs leading-snug text-amber-700">{warning}</p> : null}
  </section>
);

/** A refused action or a failed connection test, shown above the step's fields. */
const InstallStepErrorNotice: React.FC<{ error: InstallStepError }> = ({ error }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);

  return (
    <div ref={ref} role="alert" className="mb-3 space-y-1 text-sm leading-relaxed text-rose-700">
      <p className="font-semibold">{error.text}</p>
      {error.detail ? <p className="break-words"><bdi>{error.detail}</bdi></p> : null}
    </div>
  );
};
