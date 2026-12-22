import React from 'react';
import { Bell, Loader2, X } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { operationsKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { InAppNotificationAdminRow } from '../../../shared/api/contracts/notifications/inAppNotificationsAdmin';
import {
  AppButton,
  AppTableGrid,
  CreateEditModalShell,
  GridPagingFooter,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  QueryErrorPanel,
  ToolbarActionGroupWithRefresh,
  ToolbarFilterCheckbox,
  ToolbarSearchInput,
  ListPageToolbarFrame,
  ListPageShell,
} from '../../../shared/ui';
import { ListPageToolbarScrollRoot } from '../../../shared/ui/list-page/listPageToolbarChrome';
import { cn } from '../../../lib/utils';
import { formatLocaleDateTime } from '../../../shared/lib/localeDateTime';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import type { InAppNotificationsAdminPageState } from '../hooks/useInAppNotificationsAdminPage';
import {
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

/** Known values; a workflow may send any other word, which shows as it is. */
const SEVERITIES = new Set(['info', 'success', 'warning', 'error']);

type InAppNotificationsDetailModalProps = {
  notificationId: number | null;
  item: InAppNotificationAdminRow | null;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
};

const DetailItem: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0">
    <dt className={cn('text-xs', TEXT_MUTED_CLASS)}>{label}</dt>
    <dd className={cn('break-words text-sm', TEXT_DEFAULT_CLASS)}>{children}</dd>
  </div>
);

const InAppNotificationsDetailModal: React.FC<InAppNotificationsDetailModalProps> = ({
  notificationId,
  item,
  isLoading,
  error,
  onClose,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  if (notificationId === null) return null;

  const formatWhen = (iso: string | null): string => {
    return iso ? formatLocaleDateTime(iso, locale) : '—';
  };
  const title = item?.title ?? interpolateOperationsTemplate(
    t(operationsKey('inAppNotifications.detail.title')),
    { id: String(notificationId) },
  );

  return (
    <CreateEditModalShell
      size="lg"
      ariaLabel={title}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <Bell className="h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
          <bdi className="truncate" title={title}>{title}</bdi>
        </span>
      )}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      {isLoading ? (
        <p className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t(operationsKey('inAppNotifications.detail.loading'))}
        </p>
      ) : error ? (
        <p role="alert" className="text-sm font-semibold text-rose-600">
          {t(operationsKey('inAppNotifications.detail.loadFailed'))}
        </p>
      ) : item ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          <DetailItem label={t('columns.common.user')}>
            <bdi>{item.username}</bdi>
            {' '}
            <bdi className={cn('font-mono text-xs', TEXT_MUTED_CLASS)}>#{item.userId}</bdi>
          </DetailItem>
          <DetailItem label={t(operationsKey('inAppNotifications.detail.severity'))}>
            {SEVERITIES.has(item.severity)
              ? t(operationsKey(`inAppNotifications.severity.${item.severity}`))
              : <bdi>{item.severity}</bdi>}
          </DetailItem>
          <div className="min-w-0 sm:col-span-2">
            <DetailItem label={t(operationsKey('inAppNotifications.detail.body'))}>
              <span className="whitespace-pre-wrap" dir="auto">{item.body}</span>
            </DetailItem>
          </div>
          <DetailItem label={t('columns.common.source')}><bdi className="font-mono text-xs">{item.source}</bdi></DetailItem>
          <DetailItem label={t('columns.common.created')}>{formatWhen(item.createdAt)}</DetailItem>
          <DetailItem label={t(operationsKey('inAppNotifications.state.read'))}>{formatWhen(item.readAt)}</DetailItem>
          <DetailItem label={t(operationsKey('inAppNotifications.state.seen'))}>{formatWhen(item.seenAt)}</DetailItem>
          {item.href ? (
            <div className="min-w-0 sm:col-span-2">
              <DetailItem label={t(operationsKey('inAppNotifications.detail.link'))}>
                <bdi dir="ltr" className="break-all font-mono text-xs">{item.href}</bdi>
              </DetailItem>
            </div>
          ) : null}
          {item.metadataJson ? (
            <div className="min-w-0 sm:col-span-2">
              <DetailItem label={t(operationsKey('inAppNotifications.detail.metadata'))}>
                <pre dir="ltr" className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-2 font-mono text-xs">
                  {item.metadataJson}
                </pre>
              </DetailItem>
            </div>
          ) : null}
        </dl>
      ) : null}
    </CreateEditModalShell>
  );
};

type InAppNotificationsPageViewProps = {
  page: InAppNotificationsAdminPageState;
};

export const InAppNotificationsPageView: React.FC<InAppNotificationsPageViewProps> = ({ page }) => (
  <ListPageShell onGridScroll={page.onGridScroll}>
    <ListPageToolbarFrame>

      <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
        <ToolbarSearchInput
          value={page.searchInput}
          onChange={page.setSearchInput}
          placeholder={page.searchPlaceholder}
          ariaLabel={page.searchAria}
        />
        <ToolbarFilterCheckbox
          id="in-app-notifications-unread-only"
          checked={page.unreadOnly}
          onChange={page.setUnreadOnly}
        >
          {page.unreadOnlyLabel}
        </ToolbarFilterCheckbox>
      </div>
      <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
        <ToolbarActionGroupWithRefresh
          onRefresh={page.retryLoad}
          isRefreshing={page.isLoading || page.isRetrying}
          actions={[]}
        />
      </div>
    </ListPageToolbarFrame>

    <AppTableGrid
      presentation="auto"
      persistListKey={APP_LIST_PREFERENCE_KEYS.inAppNotifications}
      columns={page.gridColumns}
      rows={page.rows}
      getRowKey={(row) => String(row.id)}
      getCardRowActions={page.getCardRowActions}
      compact={{ tablet: { cardsPerRow: 2 } }}
      isLoading={page.isLoading}
      loadingMessage={page.loadingMessage}
      errorContent={
        page.isError && page.error ? (
          <QueryErrorPanel
            message={page.loadingMessage}
            detail={page.error}
            onRetry={page.retryLoad}
            isRetrying={page.isRetrying}
          />
        ) : undefined
      }
      isEmpty={!page.isLoading && !page.isError && page.rows.length === 0}
      emptyMessage={page.emptyMessage}
      footer={(
        <GridPagingFooter
          totalCount={page.totalCount}
          safePage={page.safePage}
          pageSize={page.pageSize}
          onPageSizeChange={page.setPageSize}
          sortBy="created_at"
          sortOptions={[]}
          onSortByChange={() => undefined}
          sortDirection="desc"
          onToggleSortDirection={() => undefined}
          showSortControls={false}
          totalPages={page.totalPages}
          pageNumbers={page.pageNumbers}
          onPageChange={page.setPage}
          listMode={page.listMode}
          onListModeChange={page.setListMode}
          visibleInfiniteCount={page.rows.length}
        />
      )}
    />

    <InAppNotificationsDetailModal
      notificationId={page.viewId}
      item={page.viewItem}
      isLoading={page.viewId !== null && page.isViewLoading}
      error={page.viewError}
      onClose={page.closeView}
    />
  </ListPageShell>
);
