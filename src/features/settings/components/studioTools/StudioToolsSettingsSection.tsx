import React from 'react';
import { Save } from 'lucide-react';
import {
  STUDIO_BUILDER_AREA_IDS,
  STUDIO_TOOLS_ITEM_IDS,
  type StudioToolsItemId,
} from '../../../../shared/api/contracts/studioTools/config';
import { useAppBootQuery } from '../../../../shared/api/queries/boot';
import { ALL_NODE_FEATURES } from '../../../../shared/nodeFeatures';
import { AppButton, QueryErrorPanel } from '../../../../shared/ui';
import { BORDER_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../../../shared/ui/neutralTones';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { getSettingsTypography } from '../../settingsSectionTypography';
import {
  SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS,
  SETTINGS_SURFACE_STACK_CLASS,
  SettingsDisabledFieldset,
  SettingsFormGroup,
  SettingsToggleField,
} from '../form/SettingsFormPrimitives';
import type { StudioToolsSettingsSectionModel } from './useStudioToolsSettingsSection';

/** Same labels as the menu, so each switch is easy to match to its entry. */
const ITEM_TITLE_KEYS: Record<StudioToolsItemId, string> = {
  accessAssistant: 'shell.studioTools.accessAssistant',
  inlineTranslations: 'shell.studioTools.inlineTranslations',
  editComponent: 'shell.studioTools.editComponent',
  pageLoadProfile: 'shell.studioTools.pageLoadProfile.menu',
};

export const StudioToolsSettingsSection: React.FC<{ page: StudioToolsSettingsSectionModel }> = ({ page }) => {
  const t = useSettingsFormT();
  const nodeFeatures = useAppBootQuery(false).data?.nodeFeatures ?? ALL_NODE_FEATURES;
  const config = page.draftConfig;

  if (page.isLoading) {
    return (
      <div className={getSettingsTypography('studio-tools').loadingText}>
        {t('settings.forms.studioTools.loading')}
      </div>
    );
  }

  if (page.loadError) {
    return (
      <QueryErrorPanel
        message={t('settings.forms.studioTools.loadError')}
        detail={page.loadError}
        onRetry={() => void page.retryLoad()}
      />
    );
  }

  if (!config) {
    return null;
  }

  const canBuild = nodeFeatures.includes('development');

  return (
    <div className={SETTINGS_SURFACE_STACK_CLASS}>
      <SettingsFormGroup title={t('settings.forms.studioTools.menuTitle')} sectionId="studio-tools">
        <SettingsToggleField
          id="studio-tools-enabled"
          checked={config.enabled}
          onChange={(enabled) => page.setDraftConfig({ ...config, enabled })}
          title={t('settings.forms.studioTools.enabled')}
          description={t('settings.forms.studioTools.enabledInfo')}
        />
      </SettingsFormGroup>

      <SettingsFormGroup title={t('settings.forms.studioTools.itemsTitle')} sectionId="studio-tools" divided>
        <SettingsDisabledFieldset disabled={!config.enabled}>
          <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
            {STUDIO_TOOLS_ITEM_IDS.map((id) => (
              <SettingsToggleField
                key={id}
                id={`studio-tools-${id}`}
                checked={config.items[id]}
                disabled={!config.enabled || (id === 'editComponent' && !config.builders.clientComponents)}
                onChange={(checked) => page.setDraftConfig({ ...config, items: { ...config.items, [id]: checked } })}
                title={t(ITEM_TITLE_KEYS[id])}
                description={t(`settings.forms.studioTools.${id}Info`)}
              />
            ))}
          </div>
        </SettingsDisabledFieldset>
      </SettingsFormGroup>

      <SettingsFormGroup title={t('settings.forms.studioTools.buildersTitle')} sectionId="studio-tools" divided>
        <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('settings.forms.studioTools.buildersInfo')}</p>
        <div className={SETTINGS_FORM_TWO_COL_GRID_GAP_CLASS}>
          {STUDIO_BUILDER_AREA_IDS.map((id) => (
            <SettingsToggleField
              key={id}
              id={`studio-tools-${id}`}
              checked={canBuild && config.builders[id]}
              disabled={!canBuild}
              onChange={(checked) => page.setDraftConfig({ ...config, builders: { ...config.builders, [id]: checked } })}
              title={t(`settings.forms.studioTools.${id}`)}
              description={t(`settings.forms.studioTools.${id}Info`)}
            />
          ))}
        </div>
      </SettingsFormGroup>

      {page.formError ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{page.formError}</div>
      ) : null}

      <div className={`flex justify-end border-t ${BORDER_DEFAULT_CLASS} pt-4`}>
        <AppButton type="button" intent="primary" disabled={!page.isDirty || page.isSaving} onClick={() => void page.handleSave()}>
          <Save className="h-3.5 w-3.5" />
          {page.isSaving ? t('settings.ui.saving') : t('actions.saveChanges')}
        </AppButton>
      </div>
    </div>
  );
};
