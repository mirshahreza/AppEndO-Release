import React, { useState } from 'react';
import { DisplayDate } from '../../../core/culture/displayDate';
import { BarChart3, Loader2, X } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  PROPOSAL_OUTCOME_SUMMARY_DAY_OPTIONS,
  PROPOSAL_OUTCOME_SUMMARY_DEFAULT_DAYS,
  type ProposalOutcomeDailyCount,
  type ProposalOutcomeSummary,
} from '../../../shared/api/contracts/ai/proposalOutcomeTypes';
import { useProposalOutcomeSummaryQuery } from '../../../shared/api/queries/proposalOutcomes';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { AppButton, QueryErrorPanel } from '../../../shared/ui';
import { CreateEditModalShell } from '../../../shared/ui/CreateEditModalShell';
import { UiSegmentedControl } from '../../../shared/ui/UiSegmentedControl';
import { cn } from '../../../lib/utils';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
} from '../../../shared/ui/neutralTones';

type ProposalOutcomesModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

type Translate = (key: string, params?: Record<string, string>) => string;

/** `t` only looks a key up; this also fills the `{placeholders}`. */
const useTranslate = (): { t: Translate; formatCount: (value: number) => string } => {
  const lookUp = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  return {
    t: (key, params) => (params ? interpolateOperationsTemplate(lookUp(key), params) : lookUp(key)),
    formatCount: (value) => value.toLocaleString(locale),
  };
};

const STAT_TONES = {
  accepted: 'text-emerald-700',
  rejected: 'text-rose-700',
  dismissed: 'text-amber-700',
  rate: 'text-indigo-700',
} as const;

const StatTile: React.FC<{ label: string; value: string; tone: string }> = ({ label, value, tone }) => (
  <div className={cn('rounded-md border px-3 py-2', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
    <div className={cn('text-xs font-normal', TEXT_MUTED_CLASS)}>{label}</div>
    <div className={`mt-0.5 text-xl font-semibold tabular-nums ${tone}`}>{value}</div>
  </div>
);

const DailyBars: React.FC<{ daily: ProposalOutcomeDailyCount[] }> = ({ daily }) => {
  const { t, formatCount } = useTranslate();
  const max = Math.max(1, ...daily.map((day) => day.accepted + day.rejected + day.dismissedPreApply));
  return (
    <div
      className={cn('flex h-28 items-end gap-px rounded-lg border bg-slate-50/60 px-2 pb-1 pt-2', BORDER_DEFAULT_CLASS)}
      role="img"
      aria-label={t('endo.proposalOutcomes.dailyChart')}
    >
      {daily.map((day) => {
        const total = day.accepted + day.rejected + day.dismissedPreApply;
        const title = t('endo.proposalOutcomes.dailyTooltip', {
          day: day.day,
          accepted: formatCount(day.accepted),
          rejected: formatCount(day.rejected),
          dismissed: formatCount(day.dismissedPreApply),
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

const SummaryBody: React.FC<{ summary: ProposalOutcomeSummary }> = ({ summary }) => {
  const { t, formatCount } = useTranslate();
  const reasonLabel = (reasonTag: string | null) => (
    reasonTag ? t(`endo.proposalReject.reason.${reasonTag}`) : t('endo.proposalOutcomes.noReason')
  );
  const outcomeLabel = (outcome: string) => t(`endo.proposalOutcomes.outcome.${outcome}`);
  const reasonMax = Math.max(1, ...summary.reasons.map((reason) => reason.count));

  if (summary.total === 0) {
    return <div className={cn('text-sm', TEXT_MUTED_CLASS)}>{t('endo.proposalOutcomes.empty')}</div>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label={t('endo.proposalOutcomes.accepted')} value={formatCount(summary.accepted)} tone={STAT_TONES.accepted} />
        <StatTile label={t('endo.proposalOutcomes.rejected')} value={formatCount(summary.rejected)} tone={STAT_TONES.rejected} />
        <StatTile label={t('endo.proposalOutcomes.dismissed')} value={formatCount(summary.dismissedPreApply)} tone={STAT_TONES.dismissed} />
        <StatTile
          label={t('endo.proposalOutcomes.acceptanceRate')}
          value={summary.acceptanceRate === null ? '—' : `${formatCount(Math.round(summary.acceptanceRate * 100))}%`}
          tone={STAT_TONES.rate}
        />
      </div>

      <section className="flex flex-col gap-1.5">
        <h3 className={cn('text-xs font-semibold', TEXT_DEFAULT_CLASS)}>{t('endo.proposalOutcomes.daily')}</h3>
        <DailyBars daily={summary.daily} />
        <div className={cn('flex flex-wrap gap-3 text-xs', TEXT_MUTED_CLASS)}>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-500" />{t('endo.proposalOutcomes.accepted')}</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-500" />{t('endo.proposalOutcomes.rejected')}</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-amber-400" />{t('endo.proposalOutcomes.dismissed')}</span>
        </div>
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className={cn('text-xs font-semibold', TEXT_DEFAULT_CLASS)}>{t('endo.proposalOutcomes.reasons')}</h3>
        <ul className="flex flex-col gap-1">
          {summary.reasons.map((reason) => (
            <li key={reason.reasonTag ?? 'none'} className="flex items-center gap-2 text-xs">
              <span className={cn('w-28 shrink-0 truncate sm:w-40', TEXT_DEFAULT_CLASS)}>{reasonLabel(reason.reasonTag)}</span>
              <span className="h-2 rounded-sm bg-rose-400" style={{ width: `${(reason.count / reasonMax) * 60}%` }} />
              <span className={cn('tabular-nums', TEXT_MUTED_CLASS)}>{formatCount(reason.count)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className={cn('text-xs font-semibold', TEXT_DEFAULT_CLASS)}>{t('endo.proposalOutcomes.recent')}</h3>
        <ul className={cn('divide-y rounded-lg border text-xs', DIVIDE_SUBTLE_CLASS, BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
          {summary.recentRejections.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5">
              <span className={cn('font-mono', TEXT_MUTED_CLASS)}><DisplayDate value={item.createdAt} /></span>
              <span className={cn('font-normal', item.outcome === 'dismissed_pre_apply' ? STAT_TONES.dismissed : STAT_TONES.rejected)}>{outcomeLabel(item.outcome)}</span>
              <span className={TEXT_DEFAULT_CLASS}>{reasonLabel(item.reasonTag)}</span>
              {item.sessionId ? (
                <span className={TEXT_MUTED_CLASS}>{t('endo.proposalOutcomes.session', { id: `\u2066#${item.sessionId}\u2069` })}</span>
              ) : null}
              {item.note ? <span className={cn('basis-full', TEXT_SECONDARY_CLASS)}><bdi>{item.note}</bdi></span> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

/** Light dashboard of EndO proposal outcomes and reject reasons (#331 P1/P4). */
export const ProposalOutcomesModal: React.FC<ProposalOutcomesModalProps> = ({ isOpen, onClose }) => {
  const { t, formatCount } = useTranslate();
  const [days, setDays] = useState<number>(PROPOSAL_OUTCOME_SUMMARY_DEFAULT_DAYS);
  const query = useProposalOutcomeSummaryQuery(days, isOpen);

  if (!isOpen) return null;

  return (
    <CreateEditModalShell
      size="3xl"
      ariaLabel={t('endo.proposalOutcomes.title')}
      title={(
        <span className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          {t('endo.proposalOutcomes.title')}
        </span>
      )}
      onClose={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.proposalOutcomes.description')}</p>
          <UiSegmentedControl
            ariaLabel={t('endo.proposalOutcomes.window')}
            selectedKey={String(days)}
            onSelectionChange={(key) => setDays(Number(key))}
            items={PROPOSAL_OUTCOME_SUMMARY_DAY_OPTIONS.map((option) => ({
              id: String(option),
              label: t('endo.proposalOutcomes.days', { count: formatCount(option) }),
            }))}
          />
        </div>
        {query.isLoading ? (
          <div className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t('endo.proposalOutcomes.loading')}
          </div>
        ) : query.error ? (
          <QueryErrorPanel
            message={t('endo.proposalOutcomes.loadFailed')}
            onRetry={() => { void query.refetch(); }}
            isRetrying={query.isFetching}
          />
        ) : query.data ? (
          <SummaryBody summary={query.data} />
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
