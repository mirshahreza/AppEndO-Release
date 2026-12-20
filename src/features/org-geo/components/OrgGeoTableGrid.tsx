import React from 'react';
import { Check, X } from 'lucide-react';
import { BaseTreeGrid } from '../../../components/ui/BaseTreeGrid';
import { cn } from '../../../lib/utils';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { isCompactChromeTier } from '../../../shared/lib/viewportTokens';
import type { ScopedBaseInfoTreeModel } from '../hooks/useScopedBaseInfoTree';
import { resolveGeoNodeTypeLabel } from '../lib/orgGeoNodeKind';
import type { BaseInfoTreeRow } from '../../../shared/base-info/baseInfoTypes';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { useCultureT } from '../../../core/culture/CultureContext';
import { SectionEmptyState } from '../../../shared/ui';
import { TEXT_SECONDARY_CLASS, TEXT_SUBTLE_CLASS } from '../../../shared/ui/neutralTones';

type OrgGeoTableGridProps = {
  page: ScopedBaseInfoTreeModel;
  accent: 'sky' | 'emerald';
};

const selectedRowClass = (accent: 'sky' | 'emerald') => (
  accent === 'emerald' ? 'bg-emerald-50/90' : 'bg-sky-50/90'
);

export const OrgGeoTableGrid: React.FC<OrgGeoTableGridProps> = ({ page, accent }) => {
  const t = useCultureT();
  const viewportTier = useViewportTier();
  const compactChrome = isCompactChromeTier(viewportTier);

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      {page.isLoading ? (
        <div className={cn('flex h-40 items-center justify-center text-sm', TEXT_SUBTLE_CLASS)}>{t('orgGeo.datasheet.loading')}</div>
      ) : page.error ? (
        <div className="flex h-40 items-center justify-center text-sm text-rose-500">{page.error}</div>
      ) : page.filteredTreeRows.length === 0 ? (
        <div className="flex justify-center p-6">
          <SectionEmptyState className="max-w-md text-balance text-center">{t('orgGeo.datasheet.empty')}</SectionEmptyState>
        </div>
      ) : (
        <BaseTreeGrid<BaseInfoTreeRow>
          rows={page.treeGridRows}
          persistListKey={APP_LIST_PREFERENCE_KEYS.geographicDivisionsTree}
          layout={compactChrome ? 'hybrid-stacked' : 'table'}
          expandedById={page.expandedById}
          loadingByParent={page.loadingByParent}
          moveDisabled={
            compactChrome
            || page.isMoving
            || page.isSaving
            || page.isDeleting
            || Boolean(page.editingId)
            || page.isCreateModalOpen
            || Boolean(page.deleteTarget)
          }
          onScroll={page.handleTreeScroll}
          onToggleExpand={(item) => {
            void page.toggleExpand(item.row);
          }}
          onMove={page.moveNode}
          canDrop={(sourceId, targetId, position) => page.canDropNode(sourceId, targetId, position)}
          getNodeLabel={(item) => item.row.label || item.row.title || '-'}
          onRowClick={(item) => page.setSelectedChartId(item.row.id)}
          rowClassName={(item) => (
            item.row.id === page.selectedChartId ? selectedRowClass(accent) : ''
          )}
          columns={[
            {
              key: 'type',
              header: t('orgGeo.datasheet.type'),
              className: cn('text-start', TEXT_SECONDARY_CLASS),
              headerClassName: 'w-24 text-start',
              renderCell: (item) => resolveGeoNodeTypeLabel(item.row) || '—',
            },
            {
              key: 'titleEn',
              header: t('orgGeo.datasheet.titleEn'),
              className: cn('text-start', TEXT_SECONDARY_CLASS),
              headerClassName: 'min-w-[8rem] text-start',
              renderCell: (item) => item.row.title_en || '-',
            },
            {
              key: 'titleFa',
              header: t('orgGeo.datasheet.titleFa'),
              className: cn('text-start', TEXT_SECONDARY_CLASS),
              headerClassName: 'min-w-[8rem] text-start',
              renderCell: (item) => item.row.title_fa || '-',
            },
            {
              key: 'titleAr',
              header: t('orgGeo.datasheet.titleAr'),
              className: cn('text-start', TEXT_SECONDARY_CLASS),
              headerClassName: 'min-w-[8rem] text-start',
              renderCell: (item) => item.row.title_ar || '-',
            },
            {
              key: 'active',
              header: t('orgGeo.datasheet.active'),
              className: 'text-center',
              headerClassName: 'w-20 text-center',
              renderCell: (item) => (
                <span className={cn(
                  'inline-flex h-5 w-6 items-center justify-center',
                  item.row.is_active ? 'text-emerald-700' : 'text-rose-700',
                )}>
                  {item.row.is_active ? (
                    <Check className="h-3.5 w-3.5" aria-label={t('orgGeo.datasheet.yes')} />
                  ) : (
                    <X className="h-3.5 w-3.5" aria-label={t('orgGeo.datasheet.no')} />
                  )}
                </span>
              ),
            },
          ]}
        />
      )}
    </div>
  );
};
