import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { isolateValue } from '../lib/isolateCode';
import { formatWorkflowClock } from '../lib/workflowClock';
import { workflowStatusLabel } from '../lib/workflowStatusLabel';
import { cn } from '../../../lib/utils';
import type { WorkflowProofEntry } from '../types';
import {
  BORDER_SUBTLE_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
} from '../../../shared/ui/neutralTones';

/**
 * p-99/WFT-11 (scoped down per explicit decision: enrich the existing timeline/inspector with the
 * full recorded trace detail, rather than building a separate step-by-step variable-reconstruction
 * replay engine — the trace evidence records structural facts, not a per-step variable snapshot, so
 * a byte-perfect "scrub time and see every variable" debugger isn't cleanly buildable from what's
 * durably recorded today). Every field rendered here was already loaded by `WorkflowInstanceInspectPanel`
 * for the Gantt timeline — this is a pure frontend read of already-fetched `WorkflowProofEntry[]`, no
 * new endpoint, no new capture, no schema change.
 */

const traceTypeToneClass = (traceType: string): string => {
  if (traceType.includes('FAILED') || traceType === 'ENGINE_INVARIANT') return 'border-rose-200 bg-rose-50 text-rose-700';
  if (traceType.includes('CANCELLED') || traceType === 'EVENT_FINAL_UNMATCHED') return 'border-slate-300 bg-slate-100 text-slate-600';
  if (traceType.includes('SUCCEEDED') || traceType.includes('COMPLETED') || traceType.includes('SATISFIED') || traceType.includes('WON') || traceType.includes('CLAIMED')) return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (traceType.includes('RETRY') || traceType.includes('TIMED_OUT') || traceType.includes('EXPIRED') || traceType === 'UNKNOWN') return 'border-amber-200 bg-amber-50 text-amber-800';
  return 'border-slate-200 bg-white text-slate-600';
};

const safeParse = (json: string | null): Record<string, unknown> | null => {
  if (!json) return null;
  try {
    const parsed: unknown = JSON.parse(json);
    return parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const truncate = (value: string, max = 80): string => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

/** Engine codes (selection mode, binding mode, wait and actor types) stay out of it: the expanded row has them.
 * One short, human-readable line per trace type — falls back to the raw type name for anything not
 * explicitly handled here (a closed but growing registry — see `traceTypes.ts`). */
function summarize(
  traceType: string,
  core: Record<string, unknown> | null,
  diagnostic: Record<string, unknown> | null,
  t: TranslationFn,
  locale?: string,
): string {
  const raw = (v: unknown): string => {
    if (v === undefined || v === null) return '?';
    if (typeof v === 'number') return v.toLocaleString(locale);
    return typeof v === 'string' ? v : JSON.stringify(v);
  };
  /** Isolated, so a name such as `text.template@1` keeps its order inside a right-to-left line. */
  const s = (v: unknown): string => (typeof v === 'number' ? raw(v) : isolateValue(raw(v)));
  const when = (v: unknown): string => {
    const ms = typeof v === 'string' ? Date.parse(v) : NaN;
    return Number.isNaN(ms) ? s(v) : new Date(ms).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'medium' });
  };
  const versioned = (name: unknown, version: unknown): string => isolateValue(`${raw(name)}@${typeof version === 'number' ? String(version) : raw(version)}`);
  const text = (key: string, params: Record<string, string>) => interpolateOperationsTemplate(t(`workflows.trace.s.${key}`), params);
  const parts = (...items: Array<string | false>) => items.filter(Boolean).join(' · ');
  switch (traceType) {
    case 'EXPRESSION_EVALUATED': {
      const result = core?.result as { kind?: string; typedResult?: unknown; failureCode?: string } | undefined;
      return result?.kind === 'FAILURE' ? text('evalFailed', { code: s(result.failureCode) }) : `= ${isolateValue(truncate(raw(result?.typedResult)))}`;
    }
    case 'EDGE_SELECTED':
      return text('edge', { edge: s(core?.selectedEdgeKey ?? core?.edgeKey) });
    case 'WAIT_CREATED':
      return parts(
        Boolean(core?.eventName) && text('wait', { what: s(core?.eventName) }),
        Boolean(core?.dueAt) && text('due', { time: when(core?.dueAt) }),
        Boolean(core?.timeoutAt) && text('timeout', { time: when(core?.timeoutAt) }),
      );
    case 'EVENT_CORRELATED':
      return text('matched', { event: s(core?.eventName), position: s(core?.candidateOrderPosition) });
    case 'EVENT_FINAL_UNMATCHED':
      return text('unmatched', { event: s(core?.eventName), time: when(core?.recheckUntil) });
    case 'ACTION_RESOLVED':
      return text('resolved', {
        action: versioned(core?.actionKey, core?.actionVersion),
        provider: versioned(core?.selectedProviderId, core?.selectedProviderVersion),
      });
    case 'ACTION_ATTEMPT_STARTED':
    case 'ACTION_ATTEMPT_SUCCEEDED':
    case 'ACTION_ATTEMPT_CANCELLED':
      return text('attempt', { number: s(core?.attemptNumber), detail: s(core?.providerIdentity) });
    case 'ACTION_ATTEMPT_FAILED':
    case 'ACTION_ATTEMPT_UNKNOWN':
      return text('attempt', { number: s(core?.attemptNumber), detail: s(core?.machineErrorCode) });
    case 'ACTION_RETRY_SCHEDULED':
      return text('retry', { number: s(core?.attemptNumber), time: when(core?.nextEligibleAt) });
    case 'PARALLEL_SPLIT_CREATED':
    case 'PARALLEL_JOIN_ARRIVAL':
    case 'PARALLEL_JOIN_WON':
    case 'PARALLEL_SIBLINGS_CANCELLED':
      return text('branches', { from: s(core?.splitNodeKey), to: s(core?.joinNodeKey) });
    case 'WORK_ITEM_COMPLETED':
      return text('outcome', { outcome: s(core?.outcomeKey) });
    case 'RECOVERY_CLAIMED':
      return text('lease', { time: when(core?.priorLeaseExpiry) });
    case 'SUBFLOW_COMPLETED':
      return diagnostic?.childInstanceStatus ? text('child', { status: workflowStatusLabel(t, raw(diagnostic.childInstanceStatus)) }) : '';
    case 'LATE_ACTION_RESULT_IGNORED':
      return text('ignored', { reason: s(core?.ignoredSettlementClassification), status: s(core?.persistedTerminalAttemptStatus) });
    case 'INSTANCE_FAILED':
    case 'ENGINE_INVARIANT':
      return text('cause', { code: s(core?.machineErrorCode), cause: s(core?.causalIdentity) });
    case 'COMPENSATION_STARTED':
    case 'COMPENSATION_SUCCEEDED':
      return parts(s(core?.compensatedNodeKey), versioned(core?.actionKey, core?.actionVersion));
    case 'COMPENSATION_FAILED':
      return parts(s(core?.compensatedNodeKey), s(core?.errorCode));
    case 'SAGA_COMPENSATION_COMPLETED':
      return text('compensated', { done: s(core?.compensatedCount), failed: s(core?.failedCount) });
    default:
      return '';
  }
}

/** Translated name of a log entry. A type without a text keeps its technical name. */
const traceTypeLabel = (t: TranslationFn, traceType: string): string => {
  const key = `workflows.trace.type.${traceType}`;
  const label = t(key);
  return label === key ? traceType : label;
};

const formatClock = (iso: string | null, locale?: string): string => {
  if (!iso) return '';
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? '' : formatWorkflowClock(ms, locale);
};

const TraceRow: React.FC<{ entry: WorkflowProofEntry }> = ({ entry }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const [expanded, setExpanded] = useState(false);
  const core = safeParse(entry.corePayloadJson);
  const diagnostic = safeParse(entry.diagnosticPayloadJson);
  const summary = summarize(entry.traceType, core, diagnostic, t, locale);
  const hasDetail = core !== null || diagnostic !== null;

  return (
    <li className={`border-b last:border-b-0 ${BORDER_SUBTLE_CLASS}`}>
      <button
        type="button"
        onClick={() => hasDetail && setExpanded((v) => !v)}
        className={cn('flex w-full items-start gap-1.5 px-2 py-1.5 text-start', hasDetail && 'hover:bg-slate-50')}
        aria-expanded={hasDetail ? expanded : undefined}
        disabled={!hasDetail}
      >
        {hasDetail ? (
          expanded ? <ChevronDown className={`mt-0.5 h-3 w-3 shrink-0 ${TEXT_MUTED_CLASS}`} /> : <ChevronRight className={`mt-0.5 h-3 w-3 shrink-0 rtl:-scale-x-100 ${TEXT_MUTED_CLASS}`} />
        ) : (
          <span className="mt-0.5 h-3 w-3 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn('rounded border px-1 py-0 text-xs font-semibold', traceTypeToneClass(entry.traceType))} title={entry.traceType}>{traceTypeLabel(t, entry.traceType)}</span>
            <span className={`text-xs tabular-nums ${TEXT_MUTED_CLASS}`}>#{entry.sequenceNumber.toLocaleString(locale)}</span>
            {entry.createdAt ? <span className={`text-xs tabular-nums ${TEXT_MUTED_CLASS}`}>{formatClock(entry.createdAt, locale)}</span> : null}
          </div>
          {summary ? <p className={`mt-0.5 break-words text-xs ${TEXT_SECONDARY_CLASS}`}><bdi>{summary}</bdi></p> : null}
        </div>
      </button>
      {expanded ? (
        <div className="space-y-1 px-2 pb-2 ps-6">
          {core ? (
            <div>
              <div className={`text-xs font-semibold ${TEXT_MUTED_CLASS}`}>{t('workflows.form.traceCore')}</div>
              <pre dir="ltr" className={`overflow-x-auto rounded bg-slate-50 p-1.5 font-mono text-xs ${TEXT_DEFAULT_CLASS}`}>{JSON.stringify(core, null, 2)}</pre>
            </div>
          ) : null}
          {diagnostic ? (
            <div>
              <div className={`text-xs font-semibold ${TEXT_MUTED_CLASS}`}>{t('workflows.form.traceDiagnostic')}</div>
              <pre dir="ltr" className={`overflow-x-auto rounded bg-slate-50 p-1.5 font-mono text-xs ${TEXT_DEFAULT_CLASS}`}>{JSON.stringify(diagnostic, null, 2)}</pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
};

/** Chronological (by `sequenceNumber`) trace log for one node instance — every durable evidence row
 * AppEndO recorded for it, with a one-line human summary and an expandable raw-JSON view per row. */
export const WorkflowNodeTraceLog: React.FC<{ entries: WorkflowProofEntry[] }> = ({ entries }) => {
  const t = useOptionalCultureT();
  const sorted = [...entries].sort((a, b) => a.sequenceNumber - b.sequenceNumber);

  if (sorted.length === 0) {
    return <p className={`px-2 py-1.5 text-xs ${TEXT_MUTED_CLASS}`}>{t('workflows.trace.empty')}</p>;
  }

  return (
    <ul className={`rounded border ${BORDER_SUBTLE_CLASS}`}>
      {sorted.map((entry) => (
        <TraceRow key={`${entry.sequenceNumber}`} entry={entry} />
      ))}
    </ul>
  );
};
