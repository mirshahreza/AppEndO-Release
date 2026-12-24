import React from 'react';
import { useDisplayDate } from '../../../core/culture/displayDate';
import { Pencil, Trash2, Wifi } from 'lucide-react';
import type { DataSourceRecord, DataSourceStatus } from '../../../shared/api/contracts/data-sources/types';
import {
  DevelopmentCatalogCard,
  DevelopmentCatalogCardGrid,
  QueryErrorPanel,
} from '../../../shared/ui';
import { AppGridRowActions } from '../../../shared/ui/AppGridRowActions';
import { BORDER_SUBTLE_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import {
  formatDataSourceActorLabel,
  getConnectionLabel,
} from '../utils';
import { DATA_SOURCE_CARD_BADGE_BASE_CLASS } from './ConnectivityStatusBadge';
import { DataSourceTypeIcon } from '../../../shared/data-sources/DataSourceTypeIcon';
import { useCultureT } from '../../../core/culture/CultureContext';

type DataSourceCardGridProps = {
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  onRetry?: () => void;
  isRetrying?: boolean;
  items: DataSourceRecord[];
  testingId: string | null;
  onTest: (id: string) => void;
  onEdit: (item: DataSourceRecord) => void;
  onDelete: (item: DataSourceRecord) => void;
  onScroll?: React.UIEventHandler<HTMLDivElement>;
};

const STATUS_DOT_CLASS: Partial<Record<DataSourceStatus, string>> = {
  connected: 'bg-emerald-500',
  error: 'bg-rose-500',
  testing: 'bg-amber-500',
};

export const DataSourceCardGrid: React.FC<DataSourceCardGridProps> = ({
  isLoading,
  isError,
  error,
  onRetry,
  isRetrying = false,
  items,
  testingId,
  onTest,
  onEdit,
  onDelete,
  onScroll,
}) => {
  const t = useCultureT();
  const displayDate = useDisplayDate();

  if (isLoading) {
    return (
      <div className="flex h-40 items-center justify-center text-sm font-medium text-slate-400">
        {t('dataSources.grid.loading')}
      </div>
    );
  }

  if (isError && error) {
    return (
      <QueryErrorPanel
        message={t('dataSources.grid.loadFailed')}
        detail={error}
        onRetry={onRetry}
        isRetrying={isRetrying}
      />
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-sm font-medium text-slate-400">
        {t('dataSources.grid.empty')}
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto" onScroll={onScroll}>
      <DevelopmentCatalogCardGrid density="informational">
        {items.map((item) => {
          const updatedAtLabel = displayDate.date(item.updated_at, '');
          const updatedByLabel = formatDataSourceActorLabel(item.updated_by, '');
          const updatedTitle = [item.updated_at, updatedByLabel].filter(Boolean).join(' · ');

          return (
          <DevelopmentCatalogCard
            key={item.id}
            isLoading={testingId === item.id}
            className="group relative !px-3 !py-2.5"
          >
            {item.isDefault ? (
              <div className="absolute end-3 top-3">
                <span className={`${DATA_SOURCE_CARD_BADGE_BASE_CLASS} bg-emerald-100 text-emerald-700`}>
                  {t('grid.badge.default')}
                </span>
              </div>
            ) : null}

            <div className={item.isDefault ? 'pe-16' : undefined}>
              <div className="flex items-start gap-2">
                <DataSourceTypeIcon type={item.type} className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold text-slate-900" title={item.name}>
                    {item.name}
                  </h3>
                  <p
                    className="mt-0.5 truncate font-mono text-xs leading-snug text-slate-500"
                    title={getConnectionLabel(item)}
                  >
                    <bdi dir="ltr">{getConnectionLabel(item)}</bdi>
                  </p>
                </div>
              </div>

              <p className="mt-2 text-xs font-medium text-slate-600">{item.type}</p>

              <div className="mt-2 space-y-0.5 text-xs text-slate-500">
                <p title={`${item.created_at ?? ''} · ${formatDataSourceActorLabel(item.created_by)}`}>
                  <span className="font-semibold text-slate-500">{t('columns.common.created')}</span>
                  {' '}
                  <bdi dir="ltr">{displayDate.date(item.created_at)}</bdi>
                  {' '}
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  {' '}
                  <span className="font-medium text-slate-500">
                    {formatDataSourceActorLabel(item.created_by)}
                  </span>
                </p>
                {updatedAtLabel || updatedByLabel ? (
                <p title={updatedTitle || undefined}>
                  <span className="font-semibold text-slate-500">{t('columns.common.updated')}</span>
                  {updatedAtLabel ? (
                    <>
                      {' '}
                      <bdi dir="ltr">{updatedAtLabel}</bdi>
                    </>
                  ) : null}
                  {updatedAtLabel && updatedByLabel ? (
                    <>
                      {' '}
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      {' '}
                    </>
                  ) : null}
                  {updatedByLabel ? (
                    <span className="font-medium text-slate-500">
                      {updatedByLabel}
                    </span>
                  ) : null}
                </p>
                ) : null}
              </div>
            </div>

            <div className="mt-auto">
              <div className={`flex items-center justify-between gap-2 border-t ${BORDER_SUBTLE_CLASS} pt-2`}>
                <span className={`inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold ${TEXT_MUTED_CLASS}`}>
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_CLASS[item.status] ?? 'bg-slate-300'}`} aria-hidden="true" />
                  <span className="truncate">{t(`dataSources.status.${item.status}`)}</span>
                </span>
                <AppGridRowActions
                  density="card"
                  align="end"
                  actions={[
                    {
                      id: 'test',
                      label: t('actions.test'),
                      icon: <Wifi className="h-3.5 w-3.5" aria-hidden="true" />,
                      intent: 'utility',
                      disabled: testingId === item.id,
                      onClick: () => onTest(item.id),
                    },
                    {
                      id: 'edit',
                      label: t('actions.edit'),
                      icon: <Pencil className="h-3.5 w-3.5" aria-hidden="true" />,
                      intent: 'edit',
                      onClick: () => onEdit(item),
                    },
                    {
                      id: 'delete',
                      label: t('actions.delete'),
                      icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
                      intent: 'delete',
                      disabled: item.isDefault,
                      title: item.isDefault ? t('dataSources.error.defaultCannotDelete') : undefined,
                      onClick: () => onDelete(item),
                    },
                  ]}
                />
              </div>
            </div>
          </DevelopmentCatalogCard>
          );
        })}
      </DevelopmentCatalogCardGrid>
    </div>
  );
};
