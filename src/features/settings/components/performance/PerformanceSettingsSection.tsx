import React from 'react';
import { AppButton, QueryErrorPanel, UiInput, UiSelect } from '../../../../shared/ui';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { getSettingsTypography } from '../../settingsSectionTypography';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_SURFACE_STACK_CLASS,
  SettingsField,
  SettingsFormGroup,
  SettingsToggleField,
} from '../form/SettingsFormPrimitives';
import type { PerformanceSettingsFieldView } from '../../../../shared/api/queries/performanceSettings';
import type { PerformanceSettingsSectionModel } from './usePerformanceSettingsSection';

type PerformanceSettingsSectionProps = {
  page: PerformanceSettingsSectionModel;
};

const fill = (template: string, values: Record<string, string | number | null>): string => (
  template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    return value == null ? '' : String(value);
  })
);

const numberText = (value: number | null): string => (value == null ? '' : String(value));

export const PerformanceSettingsSection: React.FC<PerformanceSettingsSectionProps> = ({ page }) => {
  const t = useSettingsFormT();
  const typo = getSettingsTypography('performance');
  const draft = page.draft;
  const view = page.view;

  if (page.isLoading) {
    return <div className={typo.loadingText}>{t('settings.forms.performance.loading')}</div>;
  }

  if (page.isError && page.loadError) {
    return (
      <QueryErrorPanel
        message={t('settings.forms.performance.loadError')}
        detail={page.loadError}
        onRetry={() => void page.retryLoad()}
      />
    );
  }

  if (!draft || !view) {
    return null;
  }

  const ruleText = (field: PerformanceSettingsFieldView): string => {
    if (!field.ruleKey) {
      return t('settings.forms.performance.rules.unavailable');
    }
    return fill(t(`settings.forms.performance.rules.${field.ruleKey}`), {
      physicalMemoryMb: view.physicalMemoryMb,
      cpuCount: view.cpuCount,
      maxWorkerThreads: view.maxWorkerThreads,
      recommended: typeof field.recommended === 'number' ? field.recommended : '',
    });
  };

  const setNumber = (
    key: 'sqlServerMaxMemoryMb' | 'edgePoolMax' | 'edgePoolMin' | 'edgePoolIdleMs' | 'edgePoolAcquireMs' | 'mssqlPoolMax' | 'mssqlPoolMin' | 'mssqlPoolIdleMs' | 'memberDirectoryCountCacheTtlMs' | 'dashboardWidgetCacheTtlMs',
    raw: string,
    allowEmpty: boolean,
  ) => {
    page.setDraft((current) => {
      if (!current) return current;
      if (!raw.trim()) {
        return { ...current, [key]: allowEmpty ? null : current[key] };
      }
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        return current;
      }
      return { ...current, [key]: Math.floor(parsed) };
    });
  };

  const applyRecommendation = (field: PerformanceSettingsFieldView) => {
    if (field.recommended == null || !page.draft) return;
    page.setDraft({ ...page.draft, [field.key]: field.recommended });
  };

  const renderNumber = (
    field: PerformanceSettingsFieldView,
    key: 'sqlServerMaxMemoryMb' | 'edgePoolMax' | 'edgePoolMin' | 'edgePoolIdleMs' | 'edgePoolAcquireMs' | 'mssqlPoolMax' | 'mssqlPoolMin' | 'mssqlPoolIdleMs' | 'memberDirectoryCountCacheTtlMs' | 'dashboardWidgetCacheTtlMs',
    allowEmpty: boolean,
  ) => {
    const configured = draft[key];
    const value = typeof configured === 'number' ? configured : null;
    return (
      <SettingsField
        key={field.key}
        label={t(`settings.forms.performance.fields.${field.key}.label`)}
        htmlFor={`performance-${field.key}`}
        hint={t(`settings.forms.performance.fields.${field.key}.help`)}
        labelInfo={ruleText(field)}
      >
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <UiInput
              id={`performance-${field.key}`}
              size="sm"
              inputMode="numeric"
              className={SETTINGS_CONTROL_CLASS}
              value={numberText(value)}
              placeholder={typeof field.recommended === 'number' ? String(field.recommended) : ''}
              onChange={(event) => setNumber(key, event.target.value, allowEmpty)}
            />
            <AppButton
              size="sm"
              intent="utility"
              disabled={field.recommended == null}
              onClick={() => applyRecommendation(field)}
            >
              {t('settings.forms.performance.applyRecommendation')}
            </AppButton>
          </div>
          <p className="text-xs text-slate-500">
            {t('settings.forms.performance.effective')}
            {': '}
            {field.effective == null ? t('settings.forms.performance.notReported') : String(field.effective)}
            {' · '}
            {t(`settings.forms.performance.apply.${field.apply}`)}
          </p>
          {field.warning === 'far' ? (
            <p className="text-xs text-amber-700">{t('settings.forms.performance.warningFar')}</p>
          ) : null}
        </div>
      </SettingsField>
    );
  };

  const fieldByKey = new Map(view.fields.map((field) => [field.key, field]));
  const sqlMemory = fieldByKey.get('sqlServerMaxMemoryMb');
  const edgeMax = fieldByKey.get('edgePoolMax');
  const edgeMin = fieldByKey.get('edgePoolMin');
  const edgeIdle = fieldByKey.get('edgePoolIdleMs');
  const edgeAcquire = fieldByKey.get('edgePoolAcquireMs');
  const mssqlMax = fieldByKey.get('mssqlPoolMax');
  const mssqlMin = fieldByKey.get('mssqlPoolMin');
  const mssqlIdle = fieldByKey.get('mssqlPoolIdleMs');
  const countTtl = fieldByKey.get('memberDirectoryCountCacheTtlMs');
  const widgetTtl = fieldByKey.get('dashboardWidgetCacheTtlMs');

  return (
    <div className={SETTINGS_SURFACE_STACK_CLASS}>
      <SettingsFormGroup
        title={t('settings.forms.performance.sqlTitle')}
        sectionId="performance"
        description={t('settings.forms.performance.sqlIntro')}
      >
        {sqlMemory ? renderNumber(sqlMemory, 'sqlServerMaxMemoryMb', true) : null}
        <SettingsField
          label={t('settings.forms.performance.fields.optimizeForAdHocWorkloads.label')}
          htmlFor="performance-adhoc"
          hint={t('settings.forms.performance.fields.optimizeForAdHocWorkloads.help')}
          labelInfo={t('settings.forms.performance.rules.adHoc')}
        >
          <UiSelect
            id="performance-adhoc"
            size="sm"
            className={SETTINGS_CONTROL_CLASS}
            value={draft.optimizeForAdHocWorkloads == null ? '' : draft.optimizeForAdHocWorkloads ? 'on' : 'off'}
            onChange={(event) => {
              const next = event.target.value;
              page.setDraft((current) => current ? {
                ...current,
                optimizeForAdHocWorkloads: next === '' ? null : next === 'on',
              } : current);
            }}
          >
            <option value="">{t('settings.forms.performance.unchanged')}</option>
            <option value="on">{t('settings.forms.performance.on')}</option>
            <option value="off">{t('settings.forms.performance.off')}</option>
          </UiSelect>
          <p className="mt-2 text-xs text-slate-500">
            {t('settings.forms.performance.effective')}
            {': '}
            {view.fields.find((field) => field.key === 'optimizeForAdHocWorkloads')?.effective == null
              ? t('settings.forms.performance.notReported')
              : view.fields.find((field) => field.key === 'optimizeForAdHocWorkloads')?.effective
                ? t('settings.forms.performance.on')
                : t('settings.forms.performance.off')}
            {' · '}
            {t('settings.forms.performance.apply.online-sql')}
          </p>
        </SettingsField>
        {!view.sqlAvailable ? (
          <p className="text-xs text-slate-500">{t('settings.forms.performance.sqlUnavailable')}</p>
        ) : null}
      </SettingsFormGroup>

      <SettingsFormGroup
        title={t('settings.forms.performance.poolTitle')}
        sectionId="performance"
        divided
        description={t('settings.forms.performance.poolIntro')}
      >
        {edgeMax ? renderNumber(edgeMax, 'edgePoolMax', true) : null}
        {edgeMin ? renderNumber(edgeMin, 'edgePoolMin', true) : null}
        {edgeIdle ? renderNumber(edgeIdle, 'edgePoolIdleMs', true) : null}
        {edgeAcquire ? renderNumber(edgeAcquire, 'edgePoolAcquireMs', true) : null}
        {mssqlMax ? renderNumber(mssqlMax, 'mssqlPoolMax', true) : null}
        {mssqlMin ? renderNumber(mssqlMin, 'mssqlPoolMin', true) : null}
        {mssqlIdle ? renderNumber(mssqlIdle, 'mssqlPoolIdleMs', true) : null}
      </SettingsFormGroup>

      <SettingsFormGroup
        title={t('settings.forms.performance.cacheTitle')}
        sectionId="performance"
        divided
        description={t('settings.forms.performance.cacheIntro')}
      >
        {countTtl ? renderNumber(countTtl, 'memberDirectoryCountCacheTtlMs', false) : null}
        {widgetTtl ? renderNumber(widgetTtl, 'dashboardWidgetCacheTtlMs', false) : null}
        <SettingsToggleField
          id="performance-header-detail"
          checked={draft.serverPerfHeaderDetail}
          onChange={(checked) => {
            page.setDraft((current) => current ? { ...current, serverPerfHeaderDetail: checked } : current);
          }}
          title={t('settings.forms.performance.fields.serverPerfHeaderDetail.label')}
          description={t('settings.forms.performance.fields.serverPerfHeaderDetail.help')}
          titleInfo={t('settings.forms.performance.rules.perfHeader')}
        />
      </SettingsFormGroup>

      {page.formError ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{page.formError}</div>
      ) : null}
    </div>
  );
};
