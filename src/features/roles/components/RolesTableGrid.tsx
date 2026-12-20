import React from 'react';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import type { GridRowActionItem } from '../../../shared/ui/AppGridRowActions';
import { AppTableGrid } from '../../../shared/ui/AppTableGrid';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { QueryErrorPanel } from '../../../shared/ui/QueryErrorPanel';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { BORDER_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import type { RoleRecord } from '../types';

type RolesTableGridProps = {
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  onRetry?: () => void;
  isRetrying?: boolean;
  columns: ReadonlyArray<AppTableGridColumnDef<RoleRecord>>;
  rows: RoleRecord[];
  getCardRowActions?: (row: RoleRecord) => readonly GridRowActionItem[];
  onScroll?: React.UIEventHandler<HTMLDivElement>;
  /** Rows after search; shown as a quiet count under the grid. */
  rowCount: number;
};

export const RolesTableGrid: React.FC<RolesTableGridProps> = ({
  isLoading,
  isError,
  error,
  onRetry,
  isRetrying = false,
  columns,
  rows,
  getCardRowActions,
  onScroll,
  rowCount,
}) => {
  const t = useOptionalCultureT();
  const showCount = !isLoading && !(isError && error) && rowCount > 0;
  return (
  <AppTableGrid
    presentation="auto"
    compact={{ tablet: { cardsPerRow: 2 } }}
    persistListKey={APP_LIST_PREFERENCE_KEYS.roles}
    columns={columns}
    rows={rows}
    getRowKey={(role) => role.id}
    getCardRowActions={getCardRowActions}
    onScroll={onScroll}
    isLoading={isLoading}
    loadingMessage={t('roles.list.loading')}
    errorContent={
      isError && error ? (
        <QueryErrorPanel message={t('roles.list.loadError')} detail={error} onRetry={onRetry} isRetrying={isRetrying} />
      ) : undefined
    }
    isEmpty={!isLoading && !(isError && error) && rows.length === 0}
    emptyMessage={t('roles.list.empty')}
    footer={showCount ? (
      <div className={`border-t ${BORDER_DEFAULT_CLASS} px-3 py-2 text-xs tabular-nums ${TEXT_MUTED_CLASS}`} aria-live="polite">
        <bdi>{t('roles.list.count').replace('{count}', rowCount.toLocaleString())}</bdi>
      </div>
    ) : undefined}
  />
  );
};
