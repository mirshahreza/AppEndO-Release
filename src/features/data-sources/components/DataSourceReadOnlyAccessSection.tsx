import React from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { cn } from '../../../lib/utils';
import {
  AppButton,
  FormField,
  FormSection,
  UiCheckboxChoice,
  UiInput,
  UiPasswordInput,
} from '../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { DataSourcesPageModel } from '../hooks/useDataSourcesPage';

type DataSourceReadOnlyAccessSectionProps = {
  page: Pick<
    DataSourcesPageModel,
    | 'editingId'
    | 'readOnlyForm'
    | 'updateReadOnlyForm'
    | 'testingReadOnly'
    | 'readOnlyTestResult'
    | 'testReadOnlyAccess'
    | 'submitting'
  >;
};

const FORM_FIELD_CLASS = 'min-w-0 w-full';

/**
 * #31 decision 15 — the separate read-only login the assistant's SQL queries (`query_readonly`)
 * run with, its allowed schemas, and a Test that reports whether the login can write.
 */
export const DataSourceReadOnlyAccessSection: React.FC<DataSourceReadOnlyAccessSectionProps> = ({ page }) => {
  const t = useOptionalCultureT();
  const form = page.readOnlyForm;
  const result = page.readOnlyTestResult;

  if (!page.editingId) {
    return (
      <FormSection
        title={t('dataSources.readOnlyAccess.title')}
        hint={t('dataSources.readOnlyAccess.hint')}
        divided
      >
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataSources.readOnlyAccess.saveFirst')}</p>
      </FormSection>
    );
  }

  const resultTone = result?.status !== 'connected'
    ? 'text-rose-700'
    : result.canWrite
      ? 'text-amber-700'
      : 'text-emerald-700';
  const resultHeadline = result?.status !== 'connected'
    ? t('dataSources.readOnlyAccess.result.failed')
    : result.canWrite
      ? t('dataSources.readOnlyAccess.result.canWrite')
      : t('dataSources.readOnlyAccess.result.readOnly');

  return (
    <FormSection
      title={t('dataSources.readOnlyAccess.title')}
      hint={t('dataSources.readOnlyAccess.hint')}
      divided
    >
      <div className="flex w-full flex-col gap-3">
        <UiCheckboxChoice
          id="datasource-read-only-enabled"
          checked={form.enabled}
          onChange={(checked) => page.updateReadOnlyForm({ enabled: checked })}
        >
          {t('dataSources.readOnlyAccess.enable')}
        </UiCheckboxChoice>
        {form.enabled ? (
          <>
            <div className="grid w-full grid-cols-1 sm:grid-cols-2 items-start gap-3">
              <FormField label={t('dataSources.readOnlyAccess.username')} required className={FORM_FIELD_CLASS} hint={t('dataSources.readOnlyAccess.usernameHint')}>
                <UiInput
                  size="sm"
                  autoDir={false}
                  dir="ltr"
                  value={form.username}
                  onChange={(e) => page.updateReadOnlyForm({ username: e.target.value })}
                  ariaLabel={t('dataSources.readOnlyAccess.username')}
                />
              </FormField>
              <FormField label={t('dataSources.readOnlyAccess.password')} className={FORM_FIELD_CLASS} hint={t('dataSources.readOnlyAccess.passwordHint')}>
                <UiPasswordInput
                  size="sm"
                  value={form.password}
                  onChange={(e) => page.updateReadOnlyForm({ password: e.target.value })}
                  placeholder={form.hasPassword ? t('dataSources.readOnlyAccess.passwordKeep') : undefined}
                  ariaLabel={t('dataSources.readOnlyAccess.password')}
                />
              </FormField>
            </div>
            <FormField label={t('dataSources.readOnlyAccess.schemas')} required className={FORM_FIELD_CLASS} hint={t('dataSources.readOnlyAccess.schemasHint')}>
              <UiInput
                size="sm"
                autoDir={false}
                dir="ltr"
                value={form.allowedSchemas}
                onChange={(e) => page.updateReadOnlyForm({ allowedSchemas: e.target.value })}
                placeholder="dbo, reporting"
                ariaLabel={t('dataSources.readOnlyAccess.schemas')}
              />
            </FormField>
            <div className="flex w-full flex-wrap items-center gap-3">
              <AppButton
                type="button"
                intent="secondary"
                size="sm"
                onClick={() => void page.testReadOnlyAccess()}
                disabled={page.testingReadOnly || page.submitting}
              >
                {page.testingReadOnly ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {t('dataSources.readOnlyAccess.testing')}
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {t('dataSources.readOnlyAccess.test')}
                  </>
                )}
              </AppButton>
              {result ? (
                <div className="min-w-0 flex-1 text-xs leading-snug" role="status">
                  <p className={cn('font-semibold', resultTone)}>{resultHeadline}</p>
                  {result.message ? <p className={TEXT_SECONDARY_CLASS}>{result.message}</p> : null}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </FormSection>
  );
};
