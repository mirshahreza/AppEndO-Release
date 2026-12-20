import React from 'react';
import type { GridListMode } from '../../../shared/lib/gridPagingConstants';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import type { AiChatSessionAdminSummary } from '../../../shared/api/contracts/ai/chatHistoryTypes';
import { AppTableGrid } from '../../../shared/ui/AppTableGrid';
import type { GridRowActionItem } from '../../../shared/ui/AppGridRowActions';
import { useCultureT } from '../../../core/culture/CultureContext';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { GridPagingFooter } from '../../../shared/ui/GridPagingFooter';
import { QueryErrorPanel } from '../../../shared/ui/QueryErrorPanel';

type ChatHistoryTableGridProps = {
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  onRetry?: () => void;
  isRetrying?: boolean;
  columns: ReadonlyArray<AppTableGridColumnDef<AiChatSessionAdminSummary>>;
  rows: AiChatSessionAdminSummary[];
  onScroll?: React.UIEventHandler<HTMLDivElement>;
  orderedSessionsCount: number;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  listMode: GridListMode;
  onListModeChange: (mode: GridListMode) => void;
  safePage: number;
  totalPages: number;
  pageNumbers: number[];
  onPageChange: (page: number) => void;
  visibleInfiniteCount?: number;
  sortBy: string;
  sortDirection: 'asc' | 'desc';
  sortOptions: ReadonlyArray<{ value: string; label: string }>;
  onSortByChange: (value: string) => void;
  onSortDirectionChange: (value: 'asc' | 'desc') => void;
  getCardRowActions: (session: AiChatSessionAdminSummary) => GridRowActionItem[];
};

export const ChatHistoryTableGrid: React.FC<ChatHistoryTableGridProps> = ({
  isLoading,
  isError,
  error,
  onRetry,
  isRetrying = false,
  columns,
  rows,
  onScroll,
  orderedSessionsCount,
  pageSize,
  onPageSizeChange,
  listMode,
  onListModeChange,
  safePage,
  totalPages,
  pageNumbers,
  onPageChange,
  visibleInfiniteCount,
  sortBy,
  sortDirection,
  sortOptions,
  onSortByChange,
  onSortDirectionChange,
  getCardRowActions,
}) => {
  const t = useCultureT();
  return (
  <AppTableGrid
    presentation="auto"
    persistListKey={APP_LIST_PREFERENCE_KEYS.chatHistory}
    columns={columns}
    rows={rows}
    getRowKey={(session) => session.id}
    getCardRowActions={(row) => getCardRowActions(row as AiChatSessionAdminSummary)}
    onScroll={onScroll}
    isLoading={isLoading}
    loadingMessage={t('chatHistory.list.loading')}
    errorContent={
      isError && error ? (
        <QueryErrorPanel
          message={t('chatHistory.list.loadError')}
          detail={error}
          onRetry={onRetry}
          isRetrying={isRetrying}
        />
      ) : undefined
    }
    isEmpty={!isLoading && !(isError && error) && rows.length === 0}
    emptyMessage={t('chatHistory.list.empty')}
    footer={(
      <GridPagingFooter
        totalCount={orderedSessionsCount}
        safePage={safePage}
        pageSize={pageSize}
        onPageSizeChange={onPageSizeChange}
        sortBy={sortBy}
        sortOptions={sortOptions}
        onSortByChange={onSortByChange}
        sortDirection={sortDirection}
        onToggleSortDirection={() => onSortDirectionChange(sortDirection === 'asc' ? 'desc' : 'asc')}
        totalPages={totalPages}
        pageNumbers={pageNumbers}
        onPageChange={onPageChange}
        listMode={listMode}
        onListModeChange={onListModeChange}
        visibleInfiniteCount={visibleInfiniteCount}
      />
    )}
  />
);
};
