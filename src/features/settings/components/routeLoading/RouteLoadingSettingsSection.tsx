import React from 'react';
import { cn } from '../../../../lib/utils';
import { AppRouteLoading } from '../../../../components/AppRouteLoading';
import type {
  PlatformRouteLoadingConfig,
  RouteLoadingLogoSize,
} from '../../../../shared/api/contracts/routeLoading/schema';
import { AppButton, QueryErrorPanel, UiSelect } from '../../../../shared/ui';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { getSettingsTypography } from '../../settingsSectionTypography';
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS,
  SETTINGS_SURFACE_STACK_CLASS,
  SettingsField,
  SettingsFormGroup,
  SettingsToggleField,
} from '../form/SettingsFormPrimitives';
import type { RouteLoadingSettingsSectionModel } from './useRouteLoadingSettingsSection';

type RouteLoadingSettingsSectionProps = {
  page: RouteLoadingSettingsSectionModel;
};

const LOGO_SIZE_OPTIONS: RouteLoadingLogoSize[] = ['compact', 'default', 'large', 'xlarge'];

function patchEmbedded(
  config: PlatformRouteLoadingConfig,
  patch: NonNullable<PlatformRouteLoadingConfig['embedded']>,
): PlatformRouteLoadingConfig {
  return {
    ...config,
    embedded: {
      ...config.embedded,
      ...patch,
    },
  };
}

export const RouteLoadingSettingsSection: React.FC<RouteLoadingSettingsSectionProps> = ({ page }) => {
  const t = useSettingsFormT();
  const typo = getSettingsTypography('route-loading');
  const config = page.draftConfig;

  if (page.isLoading) {
    return <div className={typo.loadingText}>{t('settings.forms.routeLoading.loading')}</div>;
  }

  if (page.isError && page.loadError) {
    return (
      <QueryErrorPanel
        message={t('settings.forms.routeLoading.loadError')}
        detail={page.loadError}
        onRetry={() => void page.retryLoad()}
      />
    );
  }

  if (!config || !page.previewExperience) {
    return null;
  }

  const update = (patch: Partial<PlatformRouteLoadingConfig>) => {
    page.updateDraft((current) => ({ ...current, ...patch }));
  };

  return (
    <div className={SETTINGS_SURFACE_STACK_CLASS}>
      <SettingsFormGroup title={t('settings.forms.routeLoading.previewTitle')} sectionId="route-loading">
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <AppButton
            size="sm"
            intent={page.previewVariant === 'fullscreen' ? 'primary' : 'utility'}
            onClick={() => page.setPreviewVariant('fullscreen')}
          >
            {t('settings.forms.routeLoading.previewFullscreen')}
          </AppButton>
          <AppButton
            size="sm"
            intent={page.previewVariant === 'embedded' ? 'primary' : 'utility'}
            onClick={() => page.setPreviewVariant('embedded')}
          >
            {t('settings.forms.routeLoading.previewEmbedded')}
          </AppButton>
        </div>
        <div
          className={cn(
            'relative overflow-hidden rounded-xl border border-slate-200',
            page.previewVariant === 'fullscreen'
              ? 'bg-[var(--gradient-shell-atmosphere)]'
              : 'bg-slate-100',
          )}
          style={{ minHeight: page.previewVariant === 'fullscreen' ? '14rem' : '10rem' }}
        >
          <AppRouteLoading
            variant="embedded"
            preview
            className={cn(
              'h-full min-h-0 bg-transparent',
              page.previewVariant === 'fullscreen' ? 'min-h-[14rem]' : 'min-h-[10rem]',
            )}
            experienceOverride={page.previewExperience}
          />
        </div>
      </SettingsFormGroup>

      <SettingsFormGroup title={t('settings.forms.routeLoading.fullscreenTitle')} sectionId="route-loading" divided>
        <p className="text-xs text-slate-500">{t('settings.forms.routeLoading.fullscreenIntro')}</p>
        <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
          <SettingsField label={t('settings.forms.routeLoading.logoSize')} htmlFor="route-loading-logo-size">
            <UiSelect
              id="route-loading-logo-size"
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              value={config.logoSize}
              onChange={(event) => {
                const next = event.target.value;
                if (LOGO_SIZE_OPTIONS.includes(next as RouteLoadingLogoSize)) {
                  update({ logoSize: next as RouteLoadingLogoSize });
                }
              }}
            >
              {LOGO_SIZE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {t(`settings.forms.routeLoading.logoSize.${value}`)}
                </option>
              ))}
            </UiSelect>
          </SettingsField>
          <SettingsToggleField
            id="route-loading-orbital-ring"
            checked={config.logoGlow}
            onChange={(checked) => update({ logoGlow: checked })}
            title={t('settings.forms.routeLoading.orbitalRing')}
            description={t('settings.forms.routeLoading.orbitalRingHint')}
          />
          <SettingsToggleField
            id="route-loading-orbital-motion"
            checked={config.logoBreathe}
            onChange={(checked) => update({ logoBreathe: checked })}
            title={t('settings.forms.routeLoading.orbitalRingMotion')}
            disabled={!config.logoGlow}
          />
        </div>
      </SettingsFormGroup>

      <SettingsFormGroup title={t('settings.forms.routeLoading.embeddedTitle')} sectionId="route-loading" divided>
        <p className="text-xs text-slate-500">{t('settings.forms.routeLoading.embeddedIntro')}</p>
        <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
          <SettingsField label={t('settings.forms.routeLoading.logoSize')} htmlFor="route-loading-embedded-logo-size">
            <UiSelect
              id="route-loading-embedded-logo-size"
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              value={config.embedded?.logoSize ?? config.logoSize}
              onChange={(event) => {
                const next = event.target.value;
                if (LOGO_SIZE_OPTIONS.includes(next as RouteLoadingLogoSize)) {
                  page.updateDraft((current) => patchEmbedded(current, { logoSize: next as RouteLoadingLogoSize }));
                }
              }}
            >
              {LOGO_SIZE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {t(`settings.forms.routeLoading.logoSize.${value}`)}
                </option>
              ))}
            </UiSelect>
          </SettingsField>
          <SettingsToggleField
            id="route-loading-embedded-orbital-ring"
            checked={config.embedded?.logoGlow ?? config.logoGlow}
            onChange={(checked) => {
              page.updateDraft((current) => patchEmbedded(current, { logoGlow: checked }));
            }}
            title={t('settings.forms.routeLoading.orbitalRing')}
          />
          <SettingsToggleField
            id="route-loading-embedded-orbital-motion"
            checked={config.embedded?.logoBreathe ?? config.logoBreathe}
            onChange={(checked) => {
              page.updateDraft((current) => patchEmbedded(current, { logoBreathe: checked }));
            }}
            title={t('settings.forms.routeLoading.orbitalRingMotion')}
            disabled={!(config.embedded?.logoGlow ?? config.logoGlow)}
          />
        </div>
      </SettingsFormGroup>

      {page.formError ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{page.formError}</div>
      ) : null}
    </div>
  );
};