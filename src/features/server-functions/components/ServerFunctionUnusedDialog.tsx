import * as React from 'react';
import { Loader2, Trash2, Unplug, X } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  AppButton,
  AppTableGrid,
  CreateEditModalShell,
  DevelopmentCatalogCardBadge,
  DevelopmentCatalogIconAction,
  QueryErrorPanel,
} from '../../../shared/ui';
import { useUnusedServerFunctionsQuery } from '../../../shared/api/queries/server-functions';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import { cn } from '../../../lib/utils';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import {
  NEUTRAL_BADGE_TONE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

const formatLastHitAt = (value: string | null, locale?: string): string | null => {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toLocaleDateString(locale);
};

type UnusedFunction = NonNullable<ReturnType<typeof useUnusedServerFunctionsQuery>['data']>[number];

type ServerFunctionUnusedDialogProps = {
  open: boolean;
  onClose: () => void;
  onDeleteFunction: (functionId: string) => void;
  isDeleteBusy?: boolean;
};

export const ServerFunctionUnusedDialog: React.FC<ServerFunctionUnusedDialogProps> = ({
  open,
  onClose,
  onDeleteFunction,
  isDeleteBusy = false,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const unusedQuery = useUnusedServerFunctionsQuery({ enabled: open });
  const functions = unusedQuery.data ?? [];

  if (!open) {
    return null;
  }

  const columns: AppTableGridColumnDef<UnusedFunction>[] = [
    {
      id: 'name',
      card: { role: 'title' },
      label: t('columns.common.name'),
      headerClassName: 'text-start',
      cellClassName: 'text-start',
      minWidth: 160,
      sort: false,
      isRowHeader: true,
      renderCell: (entry) => <bdi className={cn('font-semibold', TEXT_STRONG_CLASS)}>{entry.name}</bdi>,
    },
    {
      id: 'path',
      card: { role: 'subtitle' },
      label: t('columns.common.path'),
      headerClassName: 'text-start',
      cellClassName: 'text-start',
      minWidth: 200,
      sort: false,
      renderCell: (entry) => (
        <bdi dir="ltr" className={cn('font-mono text-xs', TEXT_SECONDARY_CLASS)} title={entry.path}>{entry.path}</bdi>
      ),
    },
    {
      id: 'lastUsed',
      card: { role: 'meta' },
      label: t('serverFunctions.unused.lastUsedColumn'),
      headerClassName: 'text-start',
      cellClassName: 'text-start',
      width: 170,
      sort: false,
      renderCell: (entry) => formatLastHitAt(entry.lastHitAt, locale) ?? t('serverFunctions.unused.neverUsed'),
    },
    {
      id: 'status',
      card: { role: 'meta' },
      label: t('columns.common.status'),
      headerClassName: 'text-start',
      cellClassName: 'text-start',
      width: 110,
      sort: false,
      renderCell: () => (
        <DevelopmentCatalogCardBadge className={NEUTRAL_BADGE_TONE_CLASS}>{t('serverFunctions.unused.badge')}</DevelopmentCatalogCardBadge>
      ),
    },
    {
      id: 'actions',
      card: { role: 'actions' },
      label: '',
      width: 48,
      sort: false,
      renderCell: (entry) => (
        <DevelopmentCatalogIconAction
          intent="delete"
          aria-label={interpolateOperationsTemplate(t('serverFunctions.list.action.deleteNamed'), { name: entry.name })}
          title={t('actions.delete')}
          disabled={isDeleteBusy}
          onClick={() => onDeleteFunction(entry.id)}
        >
          <Trash2 className="h-3 w-3" />
        </DevelopmentCatalogIconAction>
      ),
    },
  ];

  return (
    <CreateEditModalShell
      size="maximized"
      shellClassName={CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}
      ariaLabel={t('serverFunctions.unused.title')}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <Unplug className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          <span className="min-w-0 truncate">{t('serverFunctions.unused.title')}</span>
        </span>
      )}
      onClose={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" aria-hidden />
          {t('actions.close')}
        </AppButton>
      )}
    >
      <div>
        {unusedQuery.isLoading ? (
          <p role="status" className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t('serverFunctions.unused.loading')}
          </p>
        ) : unusedQuery.isError ? (
          <QueryErrorPanel
            message={t('serverFunctions.unused.loadFailed')}
            onRetry={() => { void unusedQuery.refetch(); }}
            isRetrying={unusedQuery.isFetching}
          />
        ) : functions.length === 0 ? (
          <p className={cn('text-sm font-normal', TEXT_MUTED_CLASS)}>{t('serverFunctions.unused.empty')}</p>
        ) : (
          <AppTableGrid
            chrome="hero"
            size="xs"
            ariaLabel={t('serverFunctions.unused.title')}
            scrollOwner="panel"
            stickyHeader={false}
            columns={columns}
            rows={functions}
            getRowKey={(entry) => entry.id}
            getCardRowActions={(row) => {
              const entry = row as UnusedFunction;
              return [{
                id: 'delete',
                label: t('actions.delete'),
                icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'delete',
                cardLabeled: true,
                disabled: isDeleteBusy,
                onClick: () => onDeleteFunction(entry.id),
              }];
            }}
          />
        )}
      </div>
    </CreateEditModalShell>
  );
};
