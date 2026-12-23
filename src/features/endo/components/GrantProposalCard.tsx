import React, { useState } from 'react';
import { useCulture } from '../../../core/culture/CultureContext';
import type { GrantProposal } from '../../../shared/api/contracts/ai/delegatedGrant';
import { scheduleEventTitleKey } from '../../../shared/api/contracts/ai/scheduledAction';
import { AppButton } from '../../../shared/ui/AppButton';
import { formatScheduleTimes } from '../lib/scheduleText';
import { GrantOperationsList } from './GrantOperationsList';

type Status = 'open' | 'starting' | 'started' | 'dismissed' | 'failed';

/**
 * #243 — the assistant proposes a background task. The card shows the whole job and all it may
 * use; the user's click gives the permission and starts it. Nothing happens without that click.
 */
export const GrantProposalCard: React.FC<{
  proposal: GrantProposal;
  onStart?: (proposal: GrantProposal) => Promise<void>;
}> = ({ proposal, onStart }) => {
  const { t, locale, calendar } = useCulture();
  const [status, setStatus] = useState<Status>('open');

  const start = async () => {
    if (!onStart) return;
    setStatus('starting');
    try {
      await onStart(proposal);
      setStatus('started');
    } catch {
      setStatus('failed');
    }
  };

  return (
    <div className="mb-2 rounded border border-sky-200 bg-sky-50/80 px-2.5 py-2 text-xs text-sky-950" data-testid="grant-proposal-card">
      <p className="text-xs text-sky-800">{t('endo.grants.card.title')}</p>
      <p className="mt-0.5 break-words font-semibold" dir="auto">{proposal.title}</p>
      <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words" dir="auto">{proposal.instructions}</p>
      {proposal.schedule ? (
        <p className="mt-1.5" data-testid="grant-proposal-schedule">
          <span className="font-semibold">{t(`endo.schedule.${proposal.schedule.kind}`)}</span>{' '}
          {proposal.schedule.kind === 'event'
            ? t(scheduleEventTitleKey(proposal.schedule.eventType))
            : <bdi>{formatScheduleTimes(proposal.nextRuns ?? [], proposal.schedule.timeZone, locale, calendar)}</bdi>}
        </p>
      ) : null}
      <p className="mb-1 mt-1.5 text-xs text-sky-800">{t('endo.grants.card.operations')}</p>
      <GrantOperationsList operations={proposal.operations} />
      <p className="mt-1.5 text-xs text-sky-800">{t('endo.grants.card.until').replace('{days}', String(proposal.days))}</p>
      {status === 'started' || status === 'dismissed' ? (
        <p className="mt-1 text-xs font-semibold" role="status">{t(status === 'started' && proposal.schedule ? 'endo.schedule.saved' : `endo.grants.card.${status}`)}</p>
      ) : (
        <>
          {status === 'failed' ? <p className="mt-1 text-xs text-rose-700" role="alert">{t('endo.grants.card.failed')}</p> : null}
          <div className="mt-1.5 flex flex-wrap gap-1">
            <AppButton type="button" size="sm" intent="primary" disabled={!onStart || status === 'starting'} onClick={() => { void start(); }}>
              {t(proposal.schedule ? 'endo.schedule.save' : 'endo.grants.card.start')}
            </AppButton>
            <AppButton type="button" size="sm" intent="secondary" disabled={status === 'starting'} onClick={() => setStatus('dismissed')}>
              {t('endo.grants.card.dismiss')}
            </AppButton>
          </div>
        </>
      )}
    </div>
  );
};
