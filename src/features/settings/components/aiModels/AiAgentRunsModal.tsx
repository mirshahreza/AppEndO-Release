import React, { useMemo, useState } from 'react';
import { ArrowLeft, Eye, ListChecks, RefreshCw } from 'lucide-react';
import { useCulture } from '../../../../core/culture/CultureContext';
import { cn } from '../../../../lib/utils';
import { microsToAmount } from '../../../../shared/api/contracts/ai/aiCost';
import {
  AGENT_RUN_DAYS,
  AGENT_RUN_FILTERS,
  type AgentRunCost,
  type AgentRunFilter,
  type AgentRunStatusName,
  type AgentRunStep,
  type AgentRunSummary,
} from '../../../../shared/api/contracts/ai/agentRunView';
import { useAgentRunQuery, useAgentRunsQuery, type AgentRunsQuery } from '../../../../shared/api/queries/aiAgentRuns';
import { useAgentStopUsersQuery, type AgentStopUser } from '../../../../shared/api/queries/aiAgentStops';
import {
  AppButton,
  AppTableGrid,
  QueryErrorPanel,
  UiCombobox,
  UiSelect,
  type AppTableGridColumnDef,
} from '../../../../shared/ui';
import { CreateEditModalShell } from '../../../../shared/ui/CreateEditModalShell';
import { BORDER_DEFAULT_CLASS, DIVIDE_SUBTLE_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../../shared/ui/neutralTones';
import { SettingsDialogCancelButton, SettingsDialogTitle } from '../form/SettingsDialogParts';

/**
 * #203 — Settings → AI Models → Agent runs: whose runs, in what state, why one failed, its steps,
 * time and cost. What was asked and answered belongs to the user and never comes here.
 */

const K = 'settings.ai.runs';
const FIELD_LABEL_CLASS = cn('mb-1 block text-xs font-semibold', TEXT_SECONDARY_CLASS);
const STATUS_CLASS: Record<AgentRunStatusName, string> = {
  running: 'text-sky-700',
  waiting_approval: 'text-amber-700',
  completed: 'text-emerald-700',
  failed: 'text-rose-700',
  interrupted: 'text-rose-700',
  stopped: TEXT_SECONDARY_CLASS,
};

const ownerOf = (run: AgentRunSummary): string => run.ownerLabel ?? `#${run.ownerUserId}`;

const useRunFormats = () => {
  const { t, locale } = useCulture();
  return useMemo(() => {
    const seconds = (ms: number): string => t(`${K}.seconds`).replace('{n}', () => (ms / 1000).toLocaleString(locale, { maximumFractionDigits: ms < 10_000 ? 1 : 0 }));
    return {
      time: (value: string | null): string => (value ? new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : ''),
      clock: (value: string): string => new Date(value).toLocaleTimeString(locale, { timeStyle: 'medium' }),
      duration: (from: string | null, to: string | null): string => {
        if (!from || !to) return '';
        const ms = Math.max(0, new Date(to).getTime() - new Date(from).getTime());
        return ms < 120_000 ? seconds(ms) : t(`${K}.minutes`).replace('{n}', () => Math.round(ms / 60_000).toLocaleString(locale));
      },
      seconds,
      number: (value: number): string => value.toLocaleString(locale),
      cost: (cost: Pick<AgentRunCost, 'costMicros' | 'currency'>): string => (
        `${microsToAmount(cost.costMicros).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${cost.currency ?? ''}`.trim()
      ),
    };
  }, [locale, t]);
};

const RunStatus: React.FC<{ status: AgentRunStatusName }> = ({ status }) => {
  const { t } = useCulture();
  return <span className={cn('font-semibold', STATUS_CLASS[status])}>{t(`${K}.status.${status}`)}</span>;
};

const RunStepLine: React.FC<{ step: AgentRunStep }> = ({ step }) => {
  const { t } = useCulture();
  const formats = useRunFormats();
  const failed = step.kind === 'tool' && step.ok === false;
  const code = (value: string) => <bdi dir="ltr" className="break-all font-mono">{value}</bdi>;
  const body = (): React.ReactNode => {
    switch (step.kind) {
      case 'tool': return (
        <>
          {code(step.operationId ?? step.tool)}
          <span className={step.ok === false ? 'font-semibold text-rose-700' : step.ok ? 'text-emerald-700' : TEXT_MUTED_CLASS}>
            {t(`${K}.step.${step.ok === false ? 'failed' : step.ok ? 'done' : 'noResult'}`)}
          </span>
          {step.errorCode ? code(step.errorCode) : null}
          {step.statusCode !== null && failed ? code(`HTTP ${step.statusCode}`) : null}
          {step.durationMs !== null ? <span className={TEXT_MUTED_CLASS}>{formats.seconds(step.durationMs)}</span> : null}
        </>
      );
      case 'model': return (
        <>
          <span>{t(`${K}.step.model`)}</span>
          {code(step.modelId)}
          <span className={TEXT_MUTED_CLASS}>{t(`${K}.step.tokens`).replace('{n}', () => formats.number(step.inputTokens + step.outputTokens))}</span>
          <span className={TEXT_MUTED_CLASS}>{formats.cost(step)}</span>
        </>
      );
      case 'approval': return <><span className="text-amber-700">{t(`${K}.step.approval`)}</span>{step.operationId ? code(step.operationId) : null}</>;
      case 'connection': return <><span className="text-amber-700">{t(`${K}.step.connection`)}</span>{code(step.server)}</>;
      case 'status': return <RunStatus status={step.status} />;
      default: return <span className="text-amber-700">{t(`${K}.step.${step.kind}`)}</span>;
    }
  };
  return (
    <li className="flex gap-3 py-1.5 text-xs">
      <time dateTime={step.at} className={cn('w-20 shrink-0 tabular-nums', TEXT_MUTED_CLASS)}>{formats.clock(step.at)}</time>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">{body()}</span>
    </li>
  );
};

const AiAgentRunDetail: React.FC<{ runId: string }> = ({ runId }) => {
  const { t } = useCulture();
  const formats = useRunFormats();
  const query = useAgentRunQuery(runId);
  if (query.isLoading) return <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(`${K}.loading`)}</p>;
  if (query.isError || !query.data) {
    return <QueryErrorPanel message={t(`${K}.loadFailed`)} onRetry={() => { void query.refetch(); }} isRetrying={query.isFetching} />;
  }
  const run = query.data;
  const facts: Array<[string, React.ReactNode]> = [
    ['status', <RunStatus key="status" status={run.status} />],
    ['owner', <bdi key="owner">{ownerOf(run)}</bdi>],
    ['origin', t(`${K}.origin.${run.origin}`)],
    ['started', formats.time(run.startedAt)],
    ['duration', formats.duration(run.startedAt, run.endedAt)],
    ['cost', formats.cost(run.cost)],
    ['modelCalls', formats.number(run.cost.modelCalls)],
    ['tokens', formats.number(run.cost.inputTokens + run.cost.outputTokens)],
    ['agent', run.agentKey ? <bdi key="agent" dir="ltr" className="break-all">{run.agentKey}</bdi> : ''],
    ['skill', run.skillId ? <bdi key="skill" dir="ltr" className="break-all">{run.skillId}</bdi> : ''],
  ];
  return (
    <div className="space-y-4">
      {run.failure ? (
        <div role="note" className={cn('space-y-1 rounded-md border px-3 py-2', BORDER_DEFAULT_CLASS)}>
          <p className="text-sm font-semibold text-rose-700">{t(`${K}.failure.${run.failure.code}`)}</p>
          {run.failure.detail ? <p dir="ltr" className={cn('break-words text-start font-mono text-xs', TEXT_SECONDARY_CLASS)}>{run.failure.detail}</p> : null}
        </div>
      ) : null}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {facts.filter(([, value]) => value !== '').map(([id, value]) => (
          <div key={id} className="min-w-0">
            <dt className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(`${K}.${id}`)}</dt>
            <dd className={cn('text-xs', TEXT_STRONG_CLASS)}>{value}</dd>
          </div>
        ))}
        <div className="col-span-2 min-w-0">
          <dt className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(`${K}.runId`)}</dt>
          <dd className={cn('break-all font-mono text-xs', TEXT_STRONG_CLASS)}><bdi dir="ltr">{run.runId}</bdi></dd>
        </div>
      </dl>
      <section className="space-y-1">
        <h3 className={cn('text-xs font-semibold', TEXT_SECONDARY_CLASS)}>{t(`${K}.steps`)}</h3>
        {run.hasEarlierSteps ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(`${K}.earlierSteps`)}</p> : null}
        {run.steps.length === 0 ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(`${K}.noSteps`)}</p> : (
          <ol className={cn('divide-y', DIVIDE_SUBTLE_CLASS)}>
            {run.steps.map((step, index) => <RunStepLine key={`${step.at}-${index}`} step={step} />)}
          </ol>
        )}
      </section>
    </div>
  );
};

const AiAgentRunsList: React.FC<{
  query: AgentRunsQuery;
  onQueryChange: (next: AgentRunsQuery) => void;
  user: AgentStopUser | null;
  onUserChange: (user: AgentStopUser | null) => void;
  onOpen: (runId: string) => void;
}> = ({ query, onQueryChange, user, onUserChange, onOpen }) => {
  const { t } = useCulture();
  const formats = useRunFormats();
  const [search, setSearch] = useState('');
  const runs = useAgentRunsQuery(query);
  const users = useAgentStopUsersQuery(user && search === user.username ? '' : search.trim(), true);
  const change = (part: Partial<AgentRunsQuery>) => onQueryChange({ ...query, page: 1, ...part });

  const columns = useMemo((): AppTableGridColumnDef<AgentRunSummary>[] => [
    { id: 'owner', label: t(`${K}.owner`), isRowHeader: true, width: 130, sort: false, renderCell: (row) => <bdi className="font-semibold">{ownerOf(row)}</bdi> },
    { id: 'status', label: t(`${K}.status`), width: 120, sort: false, card: { role: 'meta' }, renderCell: (row) => <RunStatus status={row.status} /> },
    {
      id: 'failure', label: t(`${K}.failure`), cellClassName: 'min-w-0', sort: false, card: { role: 'meta' },
      renderCell: (row) => (row.failure ? <span className="whitespace-normal">{t(`${K}.failure.${row.failure.code}`)}</span> : null),
    },
    { id: 'origin', label: t(`${K}.origin`), width: 120, sort: false, card: { role: 'meta' }, renderCell: (row) => t(`${K}.origin.${row.origin}`) },
    { id: 'started', label: t(`${K}.started`), width: 160, sort: false, card: { role: 'meta' }, renderCell: (row) => formats.time(row.startedAt) },
    { id: 'duration', label: t(`${K}.duration`), width: 90, sort: false, card: { role: 'meta' }, renderCell: (row) => formats.duration(row.startedAt, row.endedAt) },
    { id: 'cost', label: t(`${K}.cost`), width: 110, sort: false, card: { role: 'meta' }, renderCell: (row) => formats.cost(row.cost) },
    {
      id: 'open', label: t(`${K}.open`), width: 70, sort: false,
      renderCell: (row) => (
        <AppButton
          intent="secondary"
          size="icon-sm"
          aria-label={t(`${K}.openNamed`).replace('{owner}', () => ownerOf(row)).replace('{time}', () => formats.time(row.startedAt))}
          title={t(`${K}.open`)}
          onClick={() => onOpen(row.runId)}
        >
          <Eye className="h-3.5 w-3.5 text-sky-600" />
        </AppButton>
      ),
    },
  ], [formats, onOpen, t]);

  const found = users.data ?? [];
  const userItems = (user && !found.some((item) => item.id === user.id) ? [user, ...found] : found)
    .map((item) => ({ id: item.id, textValue: item.username }));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <span className={FIELD_LABEL_CLASS}>{t(`${K}.status`)}</span>
          <UiSelect size="sm" value={query.filter} ariaLabel={t(`${K}.status`)} onChange={(event) => change({ filter: event.target.value as AgentRunFilter })}>
            {AGENT_RUN_FILTERS.map((filter) => (
              <option key={filter} value={filter}>{t(filter === 'all' || filter === 'problem' ? `${K}.filter.${filter}` : `${K}.status.${filter}`)}</option>
            ))}
          </UiSelect>
        </div>
        <div>
          <span className={FIELD_LABEL_CLASS}>{t(`${K}.work`)}</span>
          <UiSelect size="sm" value={query.work} ariaLabel={t(`${K}.work`)} onChange={(event) => change({ work: event.target.value as AgentRunsQuery['work'] })}>
            <option value="all">{t(`${K}.filter.all`)}</option>
            <option value="background">{t(`${K}.work.background`)}</option>
            <option value="chat">{t(`${K}.origin.chat`)}</option>
          </UiSelect>
        </div>
        <div>
          <span className={FIELD_LABEL_CLASS}>{t(`${K}.period`)}</span>
          <UiSelect size="sm" value={String(query.days)} ariaLabel={t(`${K}.period`)} onChange={(event) => change({ days: Number(event.target.value) })}>
            {AGENT_RUN_DAYS.map((days) => (
              <option key={days} value={String(days)}>{t(`${K}.lastDays`).replace('{n}', () => formats.number(days))}</option>
            ))}
          </UiSelect>
        </div>
        <div>
          <span className={FIELD_LABEL_CLASS}>{t(`${K}.owner`)}</span>
          <UiCombobox
            size="sm"
            className="block w-full min-w-0"
            value={user?.id ?? ''}
            items={userItems}
            placeholder={t(`${K}.anyUser`)}
            ariaLabel={t(`${K}.owner`)}
            isLoading={users.isFetching}
            onInputValueChange={(value) => {
              setSearch(value);
              if (!value.trim() && user) { onUserChange(null); change({ userId: '' }); }
            }}
            onChange={(event) => {
              const chosen = userItems.find((item) => item.id === event.target.value);
              onUserChange(chosen ? { id: chosen.id, username: chosen.textValue } : null);
              change({ userId: chosen?.id ?? '' });
            }}
          />
        </div>
      </div>
      {runs.isLoading ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(`${K}.loading`)}</p>
        : runs.isError || !runs.data ? (
          <QueryErrorPanel message={t(`${K}.loadFailed`)} onRetry={() => { void runs.refetch(); }} isRetrying={runs.isFetching} />
        ) : runs.data.items.length === 0 ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(`${K}.empty`)}</p> : (
          <AppTableGrid
            chrome="hero"
            size="xs"
            ariaLabel={t(K)}
            scrollOwner="panel"
            stickyHeader={false}
            columns={columns}
            rows={runs.data.items}
            getRowKey={(row) => row.runId}
          />
        )}
      {runs.data && (query.page > 1 || runs.data.hasMore) ? (
        <div className="flex items-center gap-2">
          <AppButton intent="secondary" size="sm" disabled={query.page <= 1 || runs.isFetching} onClick={() => change({ page: query.page - 1 })}>{t(`${K}.newer`)}</AppButton>
          <AppButton intent="secondary" size="sm" disabled={!runs.data.hasMore || runs.isFetching} onClick={() => change({ page: query.page + 1 })}>{t(`${K}.older`)}</AppButton>
        </div>
      ) : null}
    </div>
  );
};

const AiAgentRunsDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useCulture();
  const [query, setQuery] = useState<AgentRunsQuery>({ filter: 'all', work: 'all', days: 7, userId: '', page: 1 });
  const [user, setUser] = useState<AgentStopUser | null>(null);
  const [openRunId, setOpenRunId] = useState<string | null>(null);
  const runs = useAgentRunsQuery(query);
  const run = useAgentRunQuery(openRunId ?? '', openRunId !== null);
  const shown = openRunId ? run : runs;
  const title = t(openRunId ? `${K}.detail` : K);
  return (
    <CreateEditModalShell
      size="5xl"
      title={<SettingsDialogTitle icon={<ListChecks className="h-4 w-4 text-sky-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      subtitle={t(`${K}.hint`)}
      onClose={onClose}
      headerExtra={(
        <AppButton
          intent="utility"
          size="icon-sm"
          onClick={() => { void shown.refetch(); }}
          disabled={shown.isFetching}
          aria-label={t(`${K}.refresh`)}
          title={t(`${K}.refresh`)}
        >
          <RefreshCw className={cn('h-3.5 w-3.5', shown.isFetching && 'animate-spin')} aria-hidden="true" />
        </AppButton>
      )}
      footer={(
        <>
          {openRunId ? (
            <AppButton intent="secondary" size="sm" onClick={() => setOpenRunId(null)}>
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              {t(`${K}.back`)}
            </AppButton>
          ) : null}
          <SettingsDialogCancelButton onClick={onClose} label={t('actions.close')} />
        </>
      )}
    >
      {openRunId
        ? <AiAgentRunDetail runId={openRunId} />
        : <AiAgentRunsList query={query} onQueryChange={setQuery} user={user} onUserChange={setUser} onOpen={setOpenRunId} />}
    </CreateEditModalShell>
  );
};

export const AiAgentRunsModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => (
  open ? <AiAgentRunsDialog onClose={onClose} /> : null
);
