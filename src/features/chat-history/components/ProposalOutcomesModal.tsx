import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  PROPOSAL_OUTCOME_SUMMARY_DAY_OPTIONS,
  PROPOSAL_OUTCOME_SUMMARY_DEFAULT_DAYS,
  type ProposalOutcomeDailyCount,
  type ProposalOutcomeSummary,
} from '../../../shared/api/contracts/ai/proposalOutcomeTypes';
import { useProposalOutcomeSummaryQuery } from '../../../shared/api/queries/proposalOutcomes';
import { AppButton } from '../../../shared/ui';
import { CreateEditModalShell } from '../../../shared/ui/CreateEditModalShell';
import { UiSegmentedControl } from '../../../shared/ui/UiSegmentedControl';
import { formatDateYmd } from '../utils';

type ProposalOutcomesModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

type Translate = (key: string, params?: Record<string, string | number>) => string;

const STAT_TONES = {
  accepted: 'text-emerald-700',
  rejected: 'text-rose-700',
  dismissed: 'text-amber-700',
  rate: 'text-indigo-700',
} as const;

const StatTile: React.FC<{ label: string; value: string; tone: string }> = ({ label, value, tone }) => (
  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
    <div className="text-[11px] font-medium text-slate-500">{label}</div>
    <div className={`mt-0.5 text-lg font-semibold tabular-nums ${tone}`}>{value}</div>
  </div>
);

const DailyBars: React.FC<{ daily: ProposalOutcomeDailyCount[]; t: Translate }> = ({ daily, t }) => {
  const max = Math.max(1, ...daily.map((day) => day.accepted + day.rejected + day.dismissedPreApply));
  return (
    <div
      className="flex h-28 items-end gap-px rounded-lg border border-slate-200 bg-slate-50/60 px-2 pb-1 pt-2"
      role="img"
      aria-label={t('endo.proposalOutcomes.dailyChart')}
    >
      {daily.map((day) => {
        const total = day.accepted + day.rejected + day.dismissedPreApply;
        const title = t('endo.proposalOutcomes.dailyTooltip', {
          day: day.day,
          accepted: day.accepted,
          rejected: day.rejected,
          dismissed: day.dismissedPreApply,
        });
        return (
          <div key={day.day} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={title}>
            <div className="flex flex-col-reverse overflow-hidden rounded-sm" style={{ height: `${(total / max) * 100}%` }}>
              <div className="bg-emerald-500" style={{ flexGrow: day.accepted }} />
              <div className="bg-rose-500" style={{ flexGrow: day.rejected }} />
              <div className="bg-amber-400" style={{ flexGrow: day.dismissedPreApply }} />
            </div>
          </div>
        );
      })}
    </div>
  );
};

const SummaryBody: React.FC<{ summary: ProposalOutcomeSummary; t: Translate }> = ({ summary, t }) => {
  const reasonLabel = (reasonTag: string | null) => (
    reasonTag ? t(`endo.proposalReject.reason.${reasonTag}`) : t('endo.proposalOutcomes.noReason')
  );
  const outcomeLabel = (outcome: string) => t(`endo.proposalOutcomes.outcome.${outcome}`);
  const reasonMax = Math.max(1, ...summary.reasons.map((reason) => reason.count));

  if (summary.total === 0) {
    return <div className="text-sm text-slate-500">{t('endo.proposalOutcomes.empty')}</div>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label={t('endo.proposalOutcomes.accepted')} value={String(summary.accepted)} tone={STAT_TONES.accepted} />
        <StatTile label={t('endo.proposalOutcomes.rejected')} value={String(summary.rejected)} tone={STAT_TONES.rejected} />
        <StatTile label={t('endo.proposalOutcomes.dismissed')} value={String(summary.dismissedPreApply)} tone={STAT_TONES.dismissed} />
        <StatTile
          label={t('endo.proposalOutcomes.acceptanceRate')}
          value={summary.acceptanceRate === null ? '—' : `${Math.round(summary.acceptanceRate * 100)}%`}
          tone={STAT_TONES.rate}
        />
      </div>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-xs font-semibold text-slate-700">{t('endo.proposalOutcomes.daily')}</h3>
        <DailyBars daily={summary.daily} t={t} />
        <div className="flex gap-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-500" />{t('endo.proposalOutcomes.accepted')}</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-500" />{t('endo.proposalOutcomes.rejected')}</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-amber-400" />{t('endo.proposalOutcomes.dismissed')}</span>
        </div>
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-xs font-semibold text-slate-700">{t('endo.proposalOutcomes.reasons')}</h3>
        <ul className="flex flex-col gap-1">
          {summary.reasons.map((reason) => (
            <li key={reason.reasonTag ?? 'none'} className="flex items-center gap-2 text-xs">
              <span className="w-40 shrink-0 truncate text-slate-700">{reasonLabel(reason.reasonTag)}</span>
              <span className="h-2 rounded-sm bg-rose-400" style={{ width: `${(reason.count / reasonMax) * 60}%` }} />
              <span className="tabular-nums text-slate-500">{reason.count}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-xs font-semibold text-slate-700">{t('endo.proposalOutcomes.recent')}</h3>
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-xs">
          {summary.recentRejections.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5">
              <span className="font-mono text-slate-500">{formatDateYmd(item.createdAt)}</span>
              <span className="font-medium text-rose-700">{outcomeLabel(item.outcome)}</span>
              <span className="text-slate-700">{reasonLabel(item.reasonTag)}</span>
              {item.sessionId ? (
                <span className="text-slate-500">{t('endo.proposalOutcomes.session', { id: item.sessionId })}</span>
              ) : null}
              {item.note ? <span className="basis-full text-slate-600">{item.note}</span> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

/** Light dashboard of EndO proposal outcomes and reject reasons (#331 P1/P4). */
export const ProposalOutcomesModal: React.FC<ProposalOutcomesModalProps> = ({ isOpen, onClose }) => {
  const t = useCultureT() as Translate;
  const [days, setDays] = useState<number>(PROPOSAL_OUTCOME_SUMMARY_DEFAULT_DAYS);
  const query = useProposalOutcomeSummaryQuery(days, isOpen);

  if (!isOpen) return null;

  return (
    <CreateEditModalShell
      size="3xl"
      title={t('endo.proposalOutcomes.title')}
      onClose={onClose}
      footer={(
        <AppButton intent="cancel" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">{t('endo.proposalOutcomes.description')}</p>
          <UiSegmentedControl
            ariaLabel={t('endo.proposalOutcomes.window')}
            selectedKey={String(days)}
            onSelectionChange={(key) => setDays(Number(key))}
            items={PROPOSAL_OUTCOME_SUMMARY_DAY_OPTIONS.map((option) => ({
              id: String(option),
              label: t('endo.proposalOutcomes.days', { count: option }),
            }))}
          />
        </div>
        {query.isLoading ? (
          <div className="text-sm text-slate-500">{t('endo.proposalOutcomes.loading')}</div>
        ) : query.error ? (
          <div className="text-sm font-semibold text-rose-600">{query.error.message}</div>
        ) : query.data ? (
          <SummaryBody summary={query.data} t={t} />
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
