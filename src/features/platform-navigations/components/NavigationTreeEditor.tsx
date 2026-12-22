import React, { useMemo } from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { cn } from '../../../lib/utils';
import { BaseTreeGrid } from '../../../components/ui/BaseTreeGrid';
import type { NavigationManifest } from '../../../shared/api/contracts/platform/navigation';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import {
  formatNavigationComponentLabel,
  formatNavigationCultureLabel,
  formatNavigationPortalLabel,
  isNavigationRedirectPortal,
  useNavigationEditorOptions,
} from '../../../shared/platform-navigations/useNavigationEditorOptions';
import {
  getNavigationItemAtPath,
  navigationManifestToTreeRows,
  rowMatchesSelection,
  selectionFromRow,
  type NavigationTreeRow,
  type NavigationTreeSelection,
} from '../lib/navigationTreeRows';
import { resolveNavColor } from '../../../shared/platform-navigations/navigationTailwindColorOptions';
import {
  NAV_DEFAULT_ICON_COLOR,
  NAV_DEFAULT_LABEL_COLOR,
} from '../../../shared/platform-navigations/navigationConstants';
import type { NavigationManifestEditorModel } from '../hooks/useNavigationManifestEditor';
import type { PlatformNavigationsPageModel } from '../hooks/usePlatformNavigationsPage';
import {
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../shared/ui/neutralTones';

type NavigationTreeEditorPage = Pick<
  NavigationManifestEditorModel | PlatformNavigationsPageModel,
  | 'editorId'
  | 'selection'
  | 'setSelection'
  | 'isEditorReadOnly'
  | 'editorMode'
  | 'moveTreeNode'
  | 'canMoveTreeNode'
>;

type NavigationTreeEditorProps = {
  page: NavigationTreeEditorPage;
  manifest: NavigationManifest;
};

const TREE_EMPTY_CELL = <span className={`text-xs ${TEXT_SUBTLE_CLASS}`}>—</span>;

function renderItemLabel(row: NavigationTreeRow, text: string): React.ReactNode {
  const labelColor = resolveNavColor(row.labelColor, NAV_DEFAULT_LABEL_COLOR);
  const iconNode = row.icon?.trim() ? (
    <NavigationIcon
      iconRef={row.icon}
      className={cn('h-4 w-4 shrink-0', resolveNavColor(row.iconColor, NAV_DEFAULT_ICON_COLOR))}
    />
  ) : null;

  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', labelColor)}>
      {iconNode}
      <span className="truncate text-sm font-semibold">{text}</span>
    </span>
  );
}

function renderNodeLabel(row: NavigationTreeRow, manifest: NavigationManifest, t: TranslationFn): React.ReactNode {
  const group = manifest.groups[row.groupIndex];
  if (row.nodeKind === 'group') {
    return (
      <span className={cn('text-sm font-semibold', TEXT_DEFAULT_CLASS)}>
        {group?.heading?.trim() || t('navigations.ungrouped')}
      </span>
    );
  }

  if (row.nodeKind === 'separator') {
    return <span className={cn('text-sm italic', TEXT_MUTED_CLASS)}>{t('navigations.nodeSeparator')}</span>;
  }

  const item = group ? getNavigationItemAtPath(group, row.itemPath) : null;
  return renderItemLabel(row, item?.label?.trim() || row.pageKey?.trim() || t('navigations.untitled'));
}

export const NavigationTreeEditor: React.FC<NavigationTreeEditorProps> = ({ page, manifest }) => {
  const t = useOptionalCultureT();
  const editorOptions = useNavigationEditorOptions(Boolean(page.editorId));
  const rows = useMemo(() => navigationManifestToTreeRows(manifest), [manifest]);

  const columns = useMemo(() => [
    {
      key: 'culture',
      header: t('navigations.item.culture'),
      className: 'w-[120px]',
      renderCell: (row: NavigationTreeRow) => {
        if (row.nodeKind !== 'item') {
          return TREE_EMPTY_CELL;
        }

        return (
          <span className={`truncate text-xs ${TEXT_SECONDARY_CLASS}`}>
            {row.cultureId?.trim()
              ? formatNavigationCultureLabel(row.cultureId, editorOptions.cultureOptions)
              : t('navigations.default')}
          </span>
        );
      },
    },
    {
      key: 'portal',
      header: t('navigations.item.portal'),
      className: 'w-[120px]',
      renderCell: (row: NavigationTreeRow) => {
        if (row.nodeKind !== 'item') {
          return TREE_EMPTY_CELL;
        }

        return (
          <span className={`truncate text-xs ${TEXT_SECONDARY_CLASS}`}>
            {row.portalSegment?.trim()
              ? formatNavigationPortalLabel(row.portalSegment, editorOptions.portalOptions)
              : t('navigations.default')}
          </span>
        );
      },
    },
    {
      key: 'component',
      header: t('navigations.item.component'),
      className: 'min-w-[180px]',
      renderCell: (row: NavigationTreeRow) => {
        if (row.nodeKind !== 'item') {
          return TREE_EMPTY_CELL;
        }

        if (isNavigationRedirectPortal(row.portalSegment, editorOptions.portalOptions)) {
          return (
            <span className={`truncate text-xs ${TEXT_MUTED_CLASS}`}>
              {t('navigations.redirectNoComponent')}
            </span>
          );
        }

        return (
          <span className={`truncate text-xs ${TEXT_SECONDARY_CLASS}`}>
            {row.pageKey?.trim()
              ? formatNavigationComponentLabel(
                row.pageKey,
                editorOptions.componentOptions,
                editorOptions.designerDrafts,
              )
              : t('navigations.notSelected')}
          </span>
        );
      },
    },
  ], [
    editorOptions.componentOptions,
    editorOptions.cultureOptions,
    editorOptions.designerDrafts,
    editorOptions.portalOptions,
    t,
  ]);

  const handleRowClick = (row: NavigationTreeRow) => {
    page.setSelection(selectionFromRow(row));
  };

  const handleMove = async (
    sourceId: string,
    targetId: string | null,
    position: Parameters<typeof page.moveTreeNode>[2],
  ) => {
    await page.moveTreeNode(sourceId, targetId, position);
  };

  return (
    <div className="flex h-full min-h-[min(28rem,50vh)] flex-1 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-auto">
        <BaseTreeGrid<NavigationTreeRow>
          rows={rows}
          columns={columns}
          expandedById={{}}
          loadingByParent={{}}
          moveDisabled={page.isEditorReadOnly || page.editorMode !== 'tree'}
          hideExpandControls
          showIdColumn={false}
          nodeColumnHeader={t('navigations.item.label')}
          getNodeLabel={(row) => renderNodeLabel(row, manifest, t)}
          rowClassName={(row) => (
            rowMatchesSelection(row, page.selection) ? 'bg-indigo-50/70' : ''
          )}
          onToggleExpand={() => {}}
          onRowClick={handleRowClick}
          onMove={handleMove}
          canDrop={page.canMoveTreeNode}
        />
      </div>
    </div>
  );
};

export type { NavigationTreeSelection };
