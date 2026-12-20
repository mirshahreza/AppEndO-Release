import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { UiColorField } from '../../../components/ui/UiColorField';
import { AppButton, UiCheckboxChoice, UiInput } from '../../../shared/ui';
import { resolveLucideIconNameFromUiHtml } from '../../../shared/lib/baseInfoUiIcon';
import { normalizeHexColor } from '../../../shared/lib/uiColorUtils';
import { InspectorLucideIconPickerField } from '../../../shared/component-designer/inspector/InspectorLucideIconPickerField';
import type { ScopedBaseInfoTreeModel } from '../hooks/useScopedBaseInfoTree';
import type { OrgGeoWorkspaceConfig } from '../lib/orgGeoWorkspaceConfig';
import { resolveOrgChartLevelTitle } from '../lib/orgChartRootConfig';
import { resolveGeoNodeTypeLabel } from '../lib/orgGeoNodeKind';
import { OrgGeoMembersPanel } from './OrgGeoMembersPanel';
import { useCultureT } from '../../../core/culture/CultureContext';
import { TEXT_SUBTLE_CLASS } from '../../../shared/ui/neutralTones';
import { cn } from '../../../lib/utils';

type OrgGeoInspectorProps = {
  page: ScopedBaseInfoTreeModel;
  config: OrgGeoWorkspaceConfig;
  onClose: () => void;
};

const toLucideUiHtml = (iconName: string): string => {
  const trimmed = iconName.trim();
  if (!trimmed) return '';
  return `<i data-lucide="${trimmed}"></i>`;
};

const InspectorHeader: React.FC<{ title: string; typeLabel: string; nodeId: string; onClose: () => void }> = ({
  title,
  typeLabel,
  nodeId,
  onClose,
}) => {
  const t = useCultureT();
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className={cn('text-[11px] font-semibold uppercase tracking-[0.14em]', TEXT_SUBTLE_CLASS)}>
          {typeLabel}
        </p>
        <h2 className="truncate text-sm font-semibold text-slate-800" title={title}>{title || '—'}</h2>
        <p className={cn('font-mono text-[11px]', TEXT_SUBTLE_CLASS)} dir="ltr">{nodeId}</p>
      </div>
      <AppButton
        type="button"
        intent="cancel"
        size="icon-sm"
        aria-label={t('orgGeo.inspector.close')}
        title={t('orgGeo.inspector.close')}
        onClick={onClose}
      >
        <X className="h-3.5 w-3.5" />
      </AppButton>
    </div>
  );
};

export const OrgGeoInspector: React.FC<OrgGeoInspectorProps> = ({ page, config, onClose }) => {
  const t = useCultureT();
  const selected = page.selectedChartRow;
  const selectedDepth = selected
    ? Math.max(0, selected.id.split('.').length - page.rootId.split('.').length)
    : 0;
  const canDelete = Boolean(selected && selected.id !== page.rootId && !selected.has_children);
  const canAddChild = Boolean(selected && selected.id !== page.rootId);

  const [titleEn, setTitleEn] = useState('');
  const [iconName, setIconName] = useState('');
  const [uiColor, setUiColor] = useState('');
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (!selected) {
      setTitleEn('');
      setIconName('');
      setUiColor('');
      setIsActive(true);
      return;
    }
    setTitleEn(selected.title_en || selected.title || selected.label || '');
    setIconName(resolveLucideIconNameFromUiHtml(selected.ui_html) || '');
    // Empty = inherit level color (same as empty icon → inherit level icon).
    setUiColor(normalizeHexColor(selected.ui_color) || '');
    setIsActive(selected.is_active !== false);
  }, [
    selected?.id,
    selected?.title_en,
    selected?.title,
    selected?.label,
    selected?.ui_html,
    selected?.ui_color,
    selected?.is_active,
  ]);

  const saveDraft = () => {
    if (!selected) return;
    void page.quickUpdateSelected({
      titleEn: titleEn.trim(),
      uiHtml: toLucideUiHtml(iconName),
      uiColor: normalizeHexColor(uiColor) || '',
      isActive,
    });
  };

  if (!selected) return null;

  const typeLabel = config.resolveNodeTypeLabel?.(selected)
    ?? resolveGeoNodeTypeLabel(selected)
    ?? resolveOrgChartLevelTitle(selectedDepth, page.rootChartConfig, (depth) => config.levelLabel(depth, t));

  return (
    <aside className="flex w-full min-w-0 shrink-0 flex-col gap-3 overflow-y-auto overflow-x-hidden border-t border-slate-200 bg-white p-4 max-lg:min-h-0 max-lg:flex-1 max-lg:shrink lg:w-80 lg:border-s lg:border-t-0">
      <InspectorHeader
        title={selected.label || selected.title || ''}
        typeLabel={typeLabel}
        nodeId={selected.id}
        onClose={onClose}
      />

      <div className="flex items-center gap-2">
        <InspectorLucideIconPickerField
          label=""
          compact
          clearable
          value={iconName}
          onChange={setIconName}
          ariaLabel={t(config.iconPickerAriaLabelKey)}
          fallbackIcon={config.fallbackIcon}
        />
        <div className="w-[7.5rem] shrink-0">
          <UiColorField
            value={uiColor}
            onChange={setUiColor}
            ariaLabel={t('orgGeo.inspector.nodeColor')}
            disabled={page.isSaving}
            placeholder="#hex"
            clearable
          />
        </div>
        <UiInput
          className="min-w-0 flex-1"
          size="sm"
          value={titleEn}
          ariaLabel={t('orgGeo.inspector.title')}
          placeholder={t('orgGeo.inspector.title')}
          disabled={page.isSaving}
          onChange={(event) => setTitleEn(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              saveDraft();
            }
          }}
        />
      </div>
      <div className="flex h-8 items-center rounded-md border border-slate-200 bg-white px-2.5 py-[2px]">
        <UiCheckboxChoice
          checked={isActive}
          disabled={page.isSaving}
          onChange={setIsActive}
          className="text-xs text-slate-700"
        >
          {t('orgGeo.datasheet.active')}
        </UiCheckboxChoice>
      </div>

      <div className="flex items-center justify-between gap-2">
        <AppButton
          intent="primary"
          size="sm"
          disabled={page.isSaving || !titleEn.trim()}
          onClick={saveDraft}
        >
          {t(page.isSaving ? 'actions.saving' : 'actions.save')}
        </AppButton>
        <AppButton
          type="button"
          intent="utility"
          size="sm"
          onClick={() => page.openEditModal(selected)}
        >
          {t('orgGeo.inspector.allFields')}
        </AppButton>
      </div>

      <OrgGeoMembersPanel dimensionKey={config.dimensionKey} nodeId={selected.id} />

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <AppButton
          type="button"
          intent="secondary"
          size="sm"
          disabled={!canAddChild || page.isLoading || page.isSaving || page.isMoving}
          onClick={() => page.openCreateChildById(selected.id)}
        >
          <Plus className="h-3.5 w-3.5" />
          {t('orgGeo.inspector.addChild')}
        </AppButton>
        <AppButton
          type="button"
          intent="destructive-soft"
          size="sm"
          disabled={!canDelete || page.isDeleting}
          onClick={() => page.openDeleteModal(selected)}
          title={
            t(selected.id === page.rootId
              ? 'orgGeo.inspector.rootCannotDelete'
              : selected.has_children
                ? 'orgGeo.inspector.removeChildrenFirst'
                : 'orgGeo.inspector.deleteNode')
          }
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t('orgGeo.inspector.delete')}
        </AppButton>
      </div>
    </aside>
  );
};
