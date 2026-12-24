import React, { useState } from 'react';
import { DisplayDate } from '../../../core/culture/displayDate';
import { Ban, RotateCw } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { MyGrant } from '../../../shared/api/contracts/ai/delegatedGrant';
import { useMyGrantsQuery, useRenewMyGrantMutation, useRevokeMyGrantMutation } from '../../../shared/api/queries/myGrants';
import { AppButton, ConfirmDialogShell, DestructiveConfirmBody, QueryErrorPanel } from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, DIVIDE_SUBTLE_CLASS, TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { GrantOperationsList } from './GrantOperationsList';

/** #243 — the user's permissions for background work: what each covers, until when, renew it or end it. */

const STATUS_CLASS: Record<MyGrant['status'], string> = {
  active: 'text-emerald-700',
  expired: 'text-amber-700',
  revoked: 'text-rose-600',
};

export const MyGrantsList: React.FC = () => {
  const t = useCultureT();
  const query = useMyGrantsQuery();
  const renew = useRenewMyGrantMutation();
  const revoke = useRevokeMyGrantMutation();
  const [ending, setEnding] = useState<MyGrant | null>(null);
  const [error, setError] = useState<string | null>(null);
  const items = query.data ?? [];

  const change = async (mutation: typeof renew, id: string): Promise<boolean> => {
    setError(null);
    try {
      await mutation.mutateAsync(id);
      return true;
    } catch {
      setError(t('endo.grants.changeFailed'));
      return false;
    }
  };

  return (
    <>
      {error && !ending ? <p className="mb-2 text-xs text-rose-600" role="alert">{error}</p> : null}
      {query.isLoading ? (
        <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.grants.loading')}</p>
      ) : query.isError ? (
        <QueryErrorPanel message={t('endo.grants.loadFailed')} onRetry={() => { void query.refetch(); }} isRetrying={query.isFetching} />
      ) : items.length === 0 ? (
        <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.grants.empty')}</p>
      ) : (
        <ul className={cn('flex flex-col divide-y rounded border', DIVIDE_SUBTLE_CLASS, BORDER_DEFAULT_CLASS)}>
          {items.map((grant) => (
            <li key={grant.id} className="flex items-start gap-2 px-3 py-2" data-testid="my-grant-row">
              <div className={cn('min-w-0 flex-1 text-xs', TEXT_STRONG_CLASS)}>
                <p className="break-words text-sm font-semibold" dir="auto">{grant.title}</p>
                <p className={cn('mb-1', TEXT_MUTED_CLASS)}>
                  <span className={STATUS_CLASS[grant.status]}>{t(`endo.grants.status.${grant.status}`)}</span>
                  {' · '}{t('endo.grants.until')}{' '}<DisplayDate value={grant.expiresAt} />
                </p>
                {grant.hasChanged && grant.status !== 'revoked' ? <p className="mb-1 text-amber-700">{t('endo.grants.hasChanged')}</p> : null}
                <GrantOperationsList operations={grant.operations} />
              </div>
              {/* A background task runs once: its permission ends with it and is not renewed. */}
              {grant.status !== 'revoked' && grant.subjectKind !== 'agent_task' ? (
                <AppButton
                  intent="secondary"
                  size="icon-sm"
                  aria-label={t('endo.grants.renewNamed').replace('{title}', () => grant.title)}
                  title={t('endo.grants.renew')}
                  disabled={renew.isPending}
                  onClick={() => { void change(renew, grant.id); }}
                >
                  <RotateCw className="h-3.5 w-3.5 text-sky-600" />
                </AppButton>
              ) : null}
              {grant.status === 'active' ? (
                <AppButton
                  intent="secondary"
                  size="icon-sm"
                  aria-label={t('endo.grants.revokeNamed').replace('{title}', () => grant.title)}
                  title={t('endo.grants.revoke')}
                  disabled={revoke.isPending}
                  onClick={() => { setError(null); setEnding(grant); }}
                >
                  <Ban className="h-3.5 w-3.5 text-rose-600" />
                </AppButton>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {ending ? (
        <ConfirmDialogShell
          size="sm"
          title={t('endo.grants.revoke')}
          icon={<Ban className="h-4 w-4" />}
          confirmIntent="destructive"
          cancelLabel={t('actions.cancel')}
          confirmLabel={t('endo.grants.revoke')}
          confirmingLabel={t('endo.grants.revoking')}
          isConfirming={revoke.isPending}
          error={error}
          onConfirm={() => { void change(revoke, ending.id).then((done) => { if (done) setEnding(null); }); }}
          onClose={() => { setError(null); setEnding(null); }}
        >
          <DestructiveConfirmBody question={t('endo.grants.revokeQuestion')} warning={t('endo.grants.revokeWarning')} entityName={ending.title} />
        </ConfirmDialogShell>
      ) : null}
    </>
  );
};
