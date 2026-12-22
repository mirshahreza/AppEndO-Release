import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Save, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { UiColorField } from '../../../components/ui/UiColorField';
import { normalizeHexColor } from '../../../shared/lib/uiColorUtils';
import { AppButton, CreateEditModalShell, ICON_ACTION_BUTTON_BASE_CLASS, ICON_ACTION_DELETE_CLASS, UiInput } from '../../../shared/ui';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { cn } from '../../../lib/utils';
import { InspectorLucideIconPickerField } from '../../../shared/component-designer/inspector/InspectorLucideIconPickerField';
import type { ScopedBaseInfoTreeModel } from '../hooks/useScopedBaseInfoTree';
import {
  createEmptyOrgChartRootConfig,
  listOrgChartLevelDepths,
  maxSavedLevelDepth,
  measureOrgChartMaxDepth,
  readOrgChartRootConfig,
  resolveOrgChartLevelColor,
  resolveOrgChartLevelIcon,
  resolveOrgChartLevelTitle,
  type OrgChartRootConfig,
} from '../lib/orgChartRootConfig';
import type { OrgGeoWorkspaceConfig } from '../lib/orgGeoWorkspaceConfig';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

type LevelDraft = {
  title: string;
  icon: string;
  color: string;
};

type OrgGeoChartSettingsDialogProps = {
  open: boolean;
  page: ScopedBaseInfoTreeModel;
  workspaceConfig: OrgGeoWorkspaceConfig;
  onClose: () => void;
};

const buildInitialDrafts = (
  depths: number[],
  savedConfig: OrgChartRootConfig,
  workspaceConfig: OrgGeoWorkspaceConfig,
  t: (key: string) => string,
): Record<string, LevelDraft> => {
  const next: Record<string, LevelDraft> = {};
  for (const depth of depths) {
    next[String(depth)] = {
      title: resolveOrgChartLevelTitle(depth, savedConfig, (d) => workspaceConfig.levelLabel(d, t)),
      icon: resolveOrgChartLevelIcon(depth, savedConfig, ''),
      color: resolveOrgChartLevelColor(depth, savedConfig),
    };
  }
  for (const [key, level] of Object.entries(savedConfig.levels)) {
    if (next[key]) continue;
    next[key] = {
      title: level.title || '',
      icon: level.icon || '',
      color: level.color || '',
    };
  }
  return next;
};

export const OrgGeoChartSettingsDialog: React.FC<OrgGeoChartSettingsDialogProps> = ({
  open,
  page,
  workspaceConfig,
  onClose,
}) => {
  const t = useOptionalCultureT();
  const levelText = (key: string, depth: number) => interpolateOperationsTemplate(
    t(`orgGeo.chartSettings.${key}`),
    { depth: String(depth) },
  );
  const close = () => {
    page.clearChartSettingsError();
    onClose();
  };
  const [drafts, setDrafts] = useState<Record<string, LevelDraft>>({});
  const [levelCount, setLevelCount] = useState(4);

  const maxTreeDepth = useMemo(() => {
    const syntheticRoot = { children: page.chartTreeData };
    return measureOrgChartMaxDepth(syntheticRoot, 0);
  }, [page.chartTreeData]);

  const savedConfig = useMemo(
    () => readOrgChartRootConfig(page.rootMetadata),
    [page.rootMetadata],
  );

  const depths = useMemo(
    () => Array.from({ length: Math.max(1, levelCount) }, (_, index) => index),
    [levelCount],
  );

  useEffect(() => {
    if (!open) return;
    const savedMax = maxSavedLevelDepth(savedConfig);
    const initialDepths = listOrgChartLevelDepths(maxTreeDepth, {
      savedMaxDepth: savedMax,
      spare: 1,
      minLevels: workspaceConfig.dimensionKey === 'geo' ? 5 : 4,
    });
    setLevelCount(initialDepths.length);
    setDrafts(buildInitialDrafts(initialDepths, savedConfig, workspaceConfig, t));
  }, [open, maxTreeDepth, savedConfig, workspaceConfig]);

  if (!open) return null;

  const updateDraft = (key: string, patch: Partial<LevelDraft>) => {
    setDrafts((current) => ({
      ...current,
      [key]: {
        title: current[key]?.title ?? '',
        icon: current[key]?.icon ?? '',
        color: current[key]?.color ?? '',
        ...patch,
      },
    }));
  };

  const handleAddLevel = () => {
    const nextDepth = levelCount;
    const key = String(nextDepth);
    setLevelCount((count) => count + 1);
    setDrafts((current) => ({
      ...current,
      [key]: {
        title: workspaceConfig.levelLabel(nextDepth, t),
        icon: '',
        color: '',
      },
    }));
  };

  const handleRemoveLevel = (depth: number) => {
    if (levelCount <= 1) return;
    const newCount = levelCount - 1;
    const next: Record<string, LevelDraft> = {};
    for (let i = 0; i < newCount; i += 1) {
      const sourceDepth = i < depth ? i : i + 1;
      const sourceKey = String(sourceDepth);
      next[String(i)] = drafts[sourceKey] ?? {
        title: workspaceConfig.levelLabel(i, t),
        icon: '',
        color: '',
      };
    }
    setLevelCount(newCount);
    setDrafts(next);
  };

  const handleSave = () => {
    const levels: OrgChartRootConfig['levels'] = {};
    for (const depth of depths) {
      const key = String(depth);
      const draft = drafts[key];
      if (!draft) continue;
      const title = draft.title.trim();
      const icon = draft.icon.trim();
      const color = normalizeHexColor(draft.color) ?? '';
      if (!title && !icon && !color) continue;
      levels[key] = {
        title: title || workspaceConfig.levelLabel(depth, t),
        ...(icon ? { icon } : {}),
        ...(color ? { color } : {}),
      };
    }
    const next: OrgChartRootConfig = {
      ...createEmptyOrgChartRootConfig(),
      levels,
    };
    void page.saveRootChartConfig(next).then((ok) => {
      if (ok) close();
    });
  };

  return (
    <CreateEditModalShell
      size="lg"
      ariaLabel={t('orgGeo.toolbar.chartSettings')}
      title={(
        <span className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-indigo-600" />
          {t('orgGeo.toolbar.chartSettings')}
        </span>
      )}
      onClose={page.isSaving ? () => undefined : close}
      footer={(
        <>
          <AppButton intent="secondary" size="sm" className="me-auto" disabled={page.isSaving} onClick={handleAddLevel}>
            <Plus className="h-3.5 w-3.5" />
            {t('orgGeo.chartSettings.addLevel')}
          </AppButton>
          <AppButton intent="cancel" size="sm" onClick={close} disabled={page.isSaving}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            onClick={handleSave}
            disabled={page.isSaving}
          >
            {page.isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {t(page.isSaving ? 'actions.saving' : 'actions.save')}
          </AppButton>
        </>
      )}
    >
      <div className="space-y-2">
        {page.chartSettingsError ? (
          <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{page.chartSettingsError}</bdi></p>
        ) : null}
        {depths.map((depth) => {
          const key = String(depth);
          const draft = drafts[key] || { title: '', icon: '', color: '' };
          return (
            <div key={key} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <span className={cn('w-14 shrink-0 text-xs font-semibold', TEXT_MUTED_CLASS)}>
                {levelText('level', depth)}
              </span>
              {/* 32px trigger + 24px clear: the slot stays when there is nothing to clear, so rows align. */}
              <div className="w-14 shrink-0">
                <InspectorLucideIconPickerField
                  label=""
                  compact
                  clearable
                  value={draft.icon}
                  onChange={(iconName) => updateDraft(key, { icon: iconName })}
                  ariaLabel={levelText('levelIcon', depth)}
                  fallbackIcon={workspaceConfig.fallbackIcon}
                />
              </div>
              <div className="w-[9.5rem] shrink-0">
                <UiColorField
                  value={draft.color}
                  onChange={(value) => updateDraft(key, { color: value })}
                  ariaLabel={levelText('levelColor', depth)}
                  disabled={page.isSaving}
                  placeholder={t('orgGeo.chartSettings.colorPlaceholder')}
                  clearable
                />
              </div>
              <div className="order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-0">
                <UiInput
                  id={`org-geo-level-title-${key}`}
                  size="sm"
                  value={draft.title}
                  placeholder={workspaceConfig.levelLabel(depth, t)}
                  ariaLabel={levelText('levelTitle', depth)}
                  disabled={page.isSaving}
                  onChange={(event) => updateDraft(key, { title: event.target.value })}
                />
              </div>
              <AppButton
                type="button"
                size="icon-sm"
                className={cn(ICON_ACTION_BUTTON_BASE_CLASS, 'ms-auto h-7 w-7 shrink-0 sm:ms-0', ICON_ACTION_DELETE_CLASS)}
                disabled={page.isSaving || levelCount <= 1}
                onClick={() => handleRemoveLevel(depth)}
                aria-label={levelText('removeLevel', depth)}
                title={levelText('removeLevel', depth)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </AppButton>
            </div>
          );
        })}
      </div>
    </CreateEditModalShell>
  );
};
