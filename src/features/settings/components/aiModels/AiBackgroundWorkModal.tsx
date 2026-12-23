import React, { useMemo, useState } from 'react';
import { Ban, CalendarClock } from 'lucide-react';
import { useCulture } from '../../../../core/culture/CultureContext';
import { cn } from '../../../../lib/utils';
import type { AdminGrant } from '../../../../shared/api/contracts/ai/delegatedGrant';
import { ADMIN_GRANTS_SHOWN, useAdminGrantsQuery, useEndGrantAsAdminMutation } from '../../../../shared/api/queries/myGrants';
import {
  AppButton,
  AppTableGrid,
  ConfirmDialogShell,
  DestructiveConfirmBody,
  QueryErrorPanel,
  type AppTableGridColumnDef,
} from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { TEXT_MUTED_CLASS } from '../../../../shared/ui/neutralTones';
import { SettingsDialogCancelButton, SettingsDialogTitle } from '../form/SettingsDialogParts';

/**
 * #203 — Settings → AI Models → Background work: whose permissions exist and in what state, and
 * ending one. The title, the operations and the results belong to the user and never come here.
 */

const STATUS_CLASS: Record<AdminGrant['status'], string> = {
  active: 'text-emerald-700', expired: 'text-amber-700', revoked: 'text-rose-600',
};

const ownerOf = (grant: AdminGrant): string => grant.ownerLabel ?? `#${grant.ownerUserId}`;

const AiBackgroundWorkContent: React.FC = () => {
  const { t, locale } = useCulture();
  const query = useAdminGrantsQuery();
  const end = useEndGrantAsAdminMutation();
  const [ending, setEnding] = useState<AdminGrant | null>(null);
  const [failed, setFailed] = useState(false);

  const columns = useMemo((): AppTableGridColumnDef<AdminGrant>[] => {
    const day = (value: string) => new Date(value).toLocaleDateString(locale, { dateStyle: 'medium' });
    return [
      { id: 'owner', label: t('settings.ai.backgroundWork.owner'), isRowHeader: true, sort: false, renderCell: (row) => <bdi>{ownerOf(row)}</bdi> },
      { id: 'kind', label: t('settings.ai.backgroundWork.kind'), width: 160, sort: false, card: { role: 'meta' }, renderCell: (row) => t(`settings.ai.backgroundWork.kind.${row.subjectKind}`) },
      {
        id: 'status', label: t('settings.ai.backgroundWork.status'), width: 110, sort: false, card: { role: 'meta' },
        renderCell: (row) => <span className={STATUS_CLASS[row.status]}>{t(`endo.grants.status.${row.status}`)}</span>,
      },
      { id: 'risk', label: t('settings.ai.backgroundWork.risk'), width: 140, sort: false, card: { role: 'meta' }, renderCell: (row) => t(`settings.ai.backgroundWork.risk.${row.maxRisk}`) },
      { id: 'expires', label: t('settings.ai.backgroundWork.expires'), width: 120, sort: false, card: { role: 'meta' }, renderCell: (row) => day(row.expiresAt) },
      { id: 'lastUsed', label: t('settings.ai.backgroundWork.lastUsed'), width: 120, sort: false, card: { role: 'meta' }, renderCell: (row) => (row.lastUsedAt ? day(row.lastUsedAt) : t('settings.ai.backgroundWork.never')) },
      {
        id: 'end', label: t('settings.ai.backgroundWork.end'), width: 80, sort: false,
        renderCell: (row) => (row.status === 'active' ? (
          <AppButton
            intent="secondary"
            size="icon-sm"
            aria-label={t('settings.ai.backgroundWork.endNamed').replace('{owner}', () => ownerOf(row))}
            title={t('settings.ai.backgroundWork.end')}
            onClick={() => { setFailed(false); setEnding(row); }}
          >
            <Ban className="h-3.5 w-3.5 text-rose-600" />
          </AppButton>
        ) : null),
      },
    ];
  }, [locale, t]);

  if (query.isLoading) return <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.ai.backgroundWork.loading')}</p>;
  if (query.isError || !query.data) {
    return <QueryErrorPanel message={t('settings.ai.backgroundWork.loadFailed')} onRetry={() => { void query.refetch(); }} isRetrying={query.isFetching} />;
  }
  const { items, totalCount } = query.data;
  return (
    <>
      {items.length === 0 ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.ai.backgroundWork.empty')}</p> : (
        <AppTableGrid
          chrome="hero"
          size="xs"
          ariaLabel={t('settings.ai.backgroundWork.title')}
          scrollOwner="panel"
          stickyHeader={false}
          columns={columns}
          rows={items}
          getRowKey={(row) => row.id}
        />
      )}
      {totalCount > ADMIN_GRANTS_SHOWN ? (
        <p className={cn('mt-2 text-xs', TEXT_MUTED_CLASS)}>
          {t('settings.ai.backgroundWork.more').replace('{shown}', String(items.length)).replace('{total}', String(totalCount))}
        </p>
      ) : null}
      {ending ? (
        <ConfirmDialogShell
          size="sm"
          title={t('settings.ai.backgroundWork.end')}
          icon={<Ban className="h-4 w-4" />}
          confirmIntent="destructive"
          cancelLabel={t('actions.cancel')}
          confirmLabel={t('settings.ai.backgroundWork.end')}
          confirmingLabel={t('settings.ai.backgroundWork.ending')}
          isConfirming={end.isPending}
          error={failed ? t('settings.ai.backgroundWork.endFailed') : null}
          onConfirm={() => {
            setFailed(false);
            end.mutateAsync(ending.id).then(() => setEnding(null), () => setFailed(true));
          }}
          onClose={() => setEnding(null)}
        >
          <DestructiveConfirmBody question={t('settings.ai.backgroundWork.endQuestion')} warning={t('settings.ai.backgroundWork.endWarning')} entityName={ownerOf(ending)} />
        </ConfirmDialogShell>
      ) : null}
    </>
  );
};

export const AiBackgroundWorkModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { t } = useCulture();
  if (!open) return null;
  return (
    <CreateEditModalShell
      size="5xl"
      title={<SettingsDialogTitle icon={<CalendarClock className="h-4 w-4 text-amber-600" />}>{t('settings.ai.backgroundWork.title')}</SettingsDialogTitle>}
      ariaLabel={t('settings.ai.backgroundWork.title')}
      subtitle={t('settings.ai.backgroundWork.hint')}
      onClose={onClose}
      footer={<SettingsDialogCancelButton onClick={onClose} label={t('actions.close')} />}
    >
      <AiBackgroundWorkContent />
    </CreateEditModalShell>
  );
};
