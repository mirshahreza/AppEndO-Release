import React from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Plus, Save, Wifi, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import {
  AppButton,
  AppToast,
  CreateEditModalShell,
  DIALOG_TOAST_Z_CLASS,
  FormField,
  FormSection,
  UiCheckboxChoice,
  UiInput,
  UiPasswordInput,
} from '../../../shared/ui';
import { pageGuideLocalProps } from '../../../shared/ui/shell/pageGuide/pageGuideChrome';
import { DataSourceType, type DataSourceFormState } from '../../../shared/api/contracts/data-sources/types';
import { isAnalyticsDataSourceType } from '../../../shared/api/contracts/data-sources/analyticsOptions';
import { isSqlServerNamedInstanceHost } from '../../../shared/lib/sqlServerAddress';
import type { DataSourcesPageModel } from '../hooks/useDataSourcesPage';
import { DataSourceReadOnlyAccessSection } from './DataSourceReadOnlyAccessSection';
import { useCultureT } from '../../../core/culture/CultureContext';

type DataSourceFormModalProps = {
  page: Pick<
    DataSourcesPageModel,
    | 'isDialogOpen'
    | 'closeDialog'
    | 'editingId'
    | 'form'
    | 'setForm'
    | 'isSqlite'
    | 'isSqlServer'
    | 'showHost'
    | 'showPort'
    | 'showUsername'
    | 'showPassword'
    | 'showDatabase'
    | 'testingDraft'
    | 'submitting'
    | 'testDraftConnectivity'
    | 'saveDataSource'
    | 'formFeedback'
    | 'supportsReadOnlyAccess'
    | 'readOnlyForm'
    | 'updateReadOnlyForm'
    | 'testingReadOnly'
    | 'readOnlyTestResult'
    | 'testReadOnlyAccess'
  >;
};

const FORM_FIELD_CLASS = 'min-w-0 w-full';

export const DataSourceFormModal: React.FC<DataSourceFormModalProps> = ({ page }) => {
  const t = useCultureT();

  if (!page.isDialogOpen) {
    return null;
  }

  const isSqlServerNamedInstance = page.isSqlServer && isSqlServerNamedInstanceHost(page.form.host);

  const setHost = (host: string) => {
    page.setForm((prev: DataSourceFormState) => {
      if (prev.type !== DataSourceType.SQL_SERVER) {
        return { ...prev, host };
      }

      const namedInstance = isSqlServerNamedInstanceHost(host);
      const wasNamedInstance = isSqlServerNamedInstanceHost(prev.host);

      return {
        ...prev,
        host,
        port: namedInstance
          ? 0
          : wasNamedInstance && prev.port === 0
            ? 1433
            : prev.port,
      };
    });
  };

  const renderConnectionFields = () => {
    if (page.isSqlite) {
      return (
        <>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-900">
            {t('dataSources.form.sqliteNotice')}
          </div>
          <FormField
            label={t('dataSources.form.databaseFilePath')}
            required
            className={FORM_FIELD_CLASS}
            hint={t('dataSources.form.databaseFilePathHint')}
          >
            <UiInput
              size="sm"
              autoDir={false}
              dir="ltr"
              value={page.form.database}
              onChange={(e) => page.setForm((prev: DataSourceFormState) => ({ ...prev, database: e.target.value }))}
              placeholder="database.sqlite"
              ariaLabel={t('dataSources.form.sqlitePathAria')}
            />
          </FormField>
        </>
      );
    }

    const connectionGridClass = isSqlServerNamedInstance
      ? 'grid-cols-2'
      : 'grid-cols-[minmax(0,1fr)_5.5rem_minmax(0,1fr)]';

    return (
      <>
        <div className={cn('grid w-full items-start gap-3', connectionGridClass)}>
          {page.showHost ? (
            <FormField label={t('dataSources.form.host')} required className={FORM_FIELD_CLASS} hint={t('dataSources.form.hostHint')}>
              <UiInput
                size="sm"
                autoDir={false}
                dir="ltr"
                value={page.form.host}
                onChange={(e) => setHost(e.target.value)}
                ariaLabel={t('dataSources.form.host')}
              />
            </FormField>
          ) : null}
          {page.showPort && !isSqlServerNamedInstance ? (
            <FormField label={t('dataSources.form.port')} required className={FORM_FIELD_CLASS} hint={t('dataSources.form.portHint')}>
              <UiInput
                size="sm"
                type="number"
                dir="ltr"
                value={page.form.port}
                onChange={(e) => page.setForm((prev: DataSourceFormState) => ({ ...prev, port: Number(e.target.value || 0) }))}
                ariaLabel={t('dataSources.form.port')}
              />
            </FormField>
          ) : null}
          {page.showDatabase ? (
            <FormField label={t('dataSources.form.database')} required className={FORM_FIELD_CLASS} hint={t('dataSources.form.databaseHint')}>
              <UiInput
                size="sm"
                autoDir={false}
                dir="ltr"
                value={page.form.database}
                onChange={(e) => page.setForm((prev: DataSourceFormState) => ({ ...prev, database: e.target.value }))}
                ariaLabel={t('dataSources.form.database')}
              />
            </FormField>
          ) : null}
          {page.showUsername ? (
            <FormField label={t('dataSources.form.username')} required className={FORM_FIELD_CLASS} hint={t('dataSources.form.usernameHint')}>
              <UiInput
                size="sm"
                autoDir={false}
                dir="ltr"
                value={page.form.username}
                onChange={(e) => page.setForm((prev: DataSourceFormState) => ({ ...prev, username: e.target.value }))}
                ariaLabel={t('dataSources.form.username')}
              />
            </FormField>
          ) : null}
          {page.showPassword ? (
            <FormField
              label={t('dataSources.form.password')}
              hint={t('dataSources.form.passwordHint')}
              className={cn(
                FORM_FIELD_CLASS,
                !isSqlServerNamedInstance && page.showUsername ? 'col-span-2' : undefined,
              )}
            >
              <UiPasswordInput
                size="sm"
                value={page.form.password}
                onChange={(e) => page.setForm((prev: DataSourceFormState) => ({ ...prev, password: e.target.value }))}
                ariaLabel={t('dataSources.form.password')}
              />
            </FormField>
          ) : null}
        </div>
        {page.isSqlServer ? (
          <div className="flex w-full flex-wrap items-center gap-4">
            <UiCheckboxChoice
              id="datasource-encrypt"
              checked={page.form.encrypt !== false}
              onChange={(checked) => page.setForm((prev: DataSourceFormState) => ({ ...prev, encrypt: checked }))}
            >
              {t('dataSources.form.encrypt')}
            </UiCheckboxChoice>
            <UiCheckboxChoice
              id="datasource-trust-cert"
              checked={page.form.trustServerCertificate !== false}
              onChange={(checked) => page.setForm((prev: DataSourceFormState) => ({ ...prev, trustServerCertificate: checked }))}
            >
              {t('dataSources.form.trustServerCertificate')}
            </UiCheckboxChoice>
          </div>
        ) : null}
      </>
    );
  };

  return (
    <>
      {page.formFeedback
        ? createPortal(
          <AppToast
            type={page.formFeedback.type}
            text={page.formFeedback.message}
            className={DIALOG_TOAST_Z_CLASS}
          />,
          document.body,
        )
        : null}
      <CreateEditModalShell
        size="lg"
        title={page.editingId ? t('dataSources.form.editTitle') : t('dataSources.form.createTitle').replace('{type}', page.form.type)}
        onClose={page.closeDialog}
        onBackdropClick={page.closeDialog}
        bodyClassName="min-h-0 w-full"
        footer={(
          <div className="flex w-full min-w-0 items-center justify-between gap-2">
            <AppButton
              type="button"
              intent="secondary"
              onClick={() => void page.testDraftConnectivity()}
              disabled={page.testingDraft || page.submitting}
              {...pageGuideLocalProps(t('actions.testConnection'), t('dataSources.form.testConnectionHint'), 16)}
            >
              {page.testingDraft ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t('dataSources.form.testing')}
                </>
              ) : (
                <>
                  <Wifi className="h-3.5 w-3.5" />
                  {t('actions.testConnection')}
                </>
              )}
            </AppButton>
            <div className="flex shrink-0 items-center gap-2">
              <AppButton type="button" intent="cancel" onClick={page.closeDialog}>
                <X className="h-3.5 w-3.5" />
                {t('actions.cancel')}
              </AppButton>
              <AppButton type="button" intent="primary" disabled={page.submitting} onClick={() => void page.saveDataSource()}>
                {page.editingId ? (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    {t('actions.saveChanges')}
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    {t('actions.create')}
                  </>
                )}
              </AppButton>
            </div>
          </div>
        )}
      >
        <div className="flex w-full flex-col gap-1">
          <FormSection
            title={t('dataSources.form.sourceSection')}
            hint={t('dataSources.form.sourceSectionHint')}
            ink="accent"
          >
            <FormField label={t('dataSources.form.name')} className={FORM_FIELD_CLASS} hint={t('dataSources.form.nameHint')}>
              <UiInput
                size="sm"
                autoDir
                value={page.form.name}
                onChange={(e) => page.setForm((prev: DataSourceFormState) => ({ ...prev, name: e.target.value }))}
                placeholder={t('dataSources.form.namePlaceholder')}
                ariaLabel={t('dataSources.form.nameAria')}
              />
            </FormField>
          </FormSection>

          <FormSection
            title={t('dataSources.form.connectionSection')}
            hint={t('dataSources.form.connectionSectionHint')}
            ink="contrast"
            divided
          >
            <div className="flex w-full flex-col gap-3">
              {renderConnectionFields()}
            </div>
          </FormSection>

          {page.supportsReadOnlyAccess ? <DataSourceReadOnlyAccessSection page={page} /> : null}

          {isAnalyticsDataSourceType(page.form.type) ? (
            <FormSection
              title={t('dataSources.form.analyticsSection')}
              hint={t('dataSources.form.analyticsSectionHint')}
              ink="accent"
              divided
            >
              <FormField
                label={t('dataSources.form.optionsJson')}
                className={FORM_FIELD_CLASS}
                hint={
                  page.form.type === DataSourceType.OLAP_BRIDGE
                    ? t('dataSources.form.optionsJsonHintOlap')
                    : page.form.type === DataSourceType.MONGODB_ANALYTICS
                      ? t('dataSources.form.optionsJsonHintMongo')
                      : t('dataSources.form.optionsJsonHintElastic')
                }
              >
                <UiInput
                  size="sm"
                  autoDir={false}
                  dir="ltr"
                  value={page.form.optionsJson}
                  onChange={(e) => page.setForm((prev: DataSourceFormState) => ({ ...prev, optionsJson: e.target.value }))}
                  placeholder='{"catalog":"Adventure Works","cube":"Sales"}'
                  ariaLabel={t('dataSources.form.optionsJsonAria')}
                />
              </FormField>
            </FormSection>
          ) : null}
        </div>
      </CreateEditModalShell>
    </>
  );
};
