import React, { useMemo, useState } from 'react';
import { Ban } from 'lucide-react';
import { useCulture } from '../../../../core/culture/CultureContext';
import { cn } from '../../../../lib/utils';
import type { AdminMcpClient } from '../../../../shared/api/contracts/ai/mcpClient';
import { ADMIN_MCP_CLIENTS_SHOWN, useAdminMcpClientsQuery, useRevokeMcpClientAsAdminMutation } from '../../../../shared/api/queries/mcpClients';
import {
  AppButton,
  AppTableGrid,
  ConfirmDialogShell,
  DestructiveConfirmBody,
  QueryErrorPanel,
  type AppTableGridColumnDef,
} from '../../../../shared/ui';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';

/** #203 — every user's outside programs for an admin: whose, with what access, and ending a key. */

const STATUS_CLASS: Record<AdminMcpClient['status'], string> = {
  active: 'text-emerald-700', expired: 'text-amber-700', revoked: 'text-rose-600',
};

export const McpClientsList: React.FC = () => {
  const { t, locale } = useCulture();
  const query = useAdminMcpClientsQuery();
  const end = useRevokeMcpClientAsAdminMutation();
  const [ending, setEnding] = useState<AdminMcpClient | null>(null);
  const [failed, setFailed] = useState(false);

  const columns = useMemo((): AppTableGridColumnDef<AdminMcpClient>[] => {
    const day = (value: string) => new Date(value).toLocaleDateString(locale, { dateStyle: 'medium' });
    return [
      { id: 'name', label: t('endo.programs.name'), isRowHeader: true, sort: false, renderCell: (row) => <bdi>{row.name}</bdi> },
      { id: 'owner', label: t('settings.ai.backgroundWork.owner'), width: 130, sort: false, card: { role: 'meta' }, renderCell: (row) => <bdi>{row.ownerLabel ?? `#${row.ownerUserId}`}</bdi> },
      { id: 'access', label: t('endo.programs.access'), width: 130, sort: false, card: { role: 'meta' }, renderCell: (row) => t(`endo.programs.access.${row.access}`) },
      {
        id: 'status', label: t('settings.ai.backgroundWork.status'), width: 100, sort: false, card: { role: 'meta' },
        renderCell: (row) => <span className={STATUS_CLASS[row.status]}>{t(`endo.grants.status.${row.status}`)}</span>,
      },
      { id: 'expires', label: t('settings.ai.backgroundWork.expires'), width: 120, sort: false, card: { role: 'meta' }, renderCell: (row) => day(row.expiresAt) },
      { id: 'lastUsed', label: t('settings.ai.backgroundWork.lastUsed'), width: 120, sort: false, card: { role: 'meta' }, renderCell: (row) => (row.lastUsedAt ? day(row.lastUsedAt) : t('settings.ai.backgroundWork.never')) },
      {
        id: 'end', label: t('endo.programs.end'), width: 90, sort: false,
        renderCell: (row) => (row.status === 'active' ? (
          <AppButton
            intent="secondary"
            size="icon-sm"
            aria-label={t('endo.programs.endNamed').replace('{name}', () => row.name)}
            title={t('endo.programs.end')}
            onClick={() => { setFailed(false); setEnding(row); }}
          >
            <Ban className="h-3.5 w-3.5 text-rose-600" />
          </AppButton>
        ) : null),
      },
    ];
  }, [locale, t]);

  const title = t('settings.mcp.inbound.programs');
  const heading = <h3 className={cn('text-xs font-semibold', TEXT_SECONDARY_CLASS)}>{title}</h3>;
  if (query.isLoading) return <section className="space-y-2">{heading}<p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.grants.loading')}</p></section>;
  if (query.isError || !query.data) {
    return (
      <section className="space-y-2">
        {heading}
        <QueryErrorPanel message={t('endo.grants.loadFailed')} onRetry={() => { void query.refetch(); }} isRetrying={query.isFetching} />
      </section>
    );
  }
  const { items, totalCount } = query.data;

  return (
    <section className="space-y-2">
      {heading}
      {items.length === 0 ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.mcp.inbound.programsEmpty')}</p> : (
        <AppTableGrid
          chrome="hero"
          size="xs"
          ariaLabel={title}
          scrollOwner="panel"
          stickyHeader={false}
          columns={columns}
          rows={items}
          getRowKey={(row) => row.id}
        />
      )}
      {totalCount > ADMIN_MCP_CLIENTS_SHOWN ? (
        <p className={cn('text-xs', TEXT_MUTED_CLASS)}>
          {t('settings.ai.backgroundWork.more').replace('{shown}', String(items.length)).replace('{total}', String(totalCount))}
        </p>
      ) : null}
      {ending ? (
        <ConfirmDialogShell
          size="sm"
          title={t('endo.programs.end')}
          icon={<Ban className="h-4 w-4" />}
          confirmIntent="destructive"
          cancelLabel={t('actions.cancel')}
          confirmLabel={t('endo.programs.end')}
          confirmingLabel={t('endo.grants.revoking')}
          isConfirming={end.isPending}
          error={failed ? t('endo.grants.changeFailed') : null}
          onConfirm={() => {
            setFailed(false);
            end.mutateAsync(ending.id).then(() => setEnding(null), () => setFailed(true));
          }}
          onClose={() => setEnding(null)}
        >
          <DestructiveConfirmBody question={t('endo.programs.endQuestion')} warning={t('endo.programs.endWarning')} entityName={ending.name} />
        </ConfirmDialogShell>
      ) : null}
    </section>
  );
};
