import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Loader2, RefreshCw } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { FloatingPanelShell } from '../../../shared/ui/FloatingPanelShell';
import { AppButton, QueryErrorPanel } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { workflowRuntimeApi } from '../api/workflowRuntimeApi';
import { formatDisplayDateYmd } from '../../../shared/lib/gridDateFormat';
import type { WorkItemSlaViolation } from '../types';

const PANEL_BOUNDS = { minWidth: 420, maxWidth: 760, minHeight: 360, maximizeInset: 24 };

/** Isolated, so the year-month-day order survives inside right-to-left text. */
const formatDate = (value: string | null): string => `\u2066${formatDisplayDateYmd(value, '—')}\u2069`;

const formatDuration = (ms: number, locale: string | undefined): string => {
  const unit = (value: number, name: 'day' | 'hour' | 'minute') => (
    value.toLocaleString(locale, { style: 'unit', unit: name, unitDisplay: 'long' })
  );
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return unit(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  const parts = hours < 24
    ? [unit(hours, 'hour'), minutes % 60 ? unit(minutes % 60, 'minute') : null]
    : [unit(Math.floor(hours / 24), 'day'), hours % 24 ? unit(hours % 24, 'hour') : null];
  return parts.filter(Boolean).join(' ');
};

/**
 * HWF-4.5 — SLA Violations dashboard: reports on `dueAt` (HWF-2.1, pure metadata with zero automatic
 * behavior of its own) so operators can actually see the breaches that data was already recording.
 * Same "operator inbox for a data gap the model already supports" shape as
 * `WorkflowDeadLettersPanel.tsx`/WFV2-12 — read-only, no resolve/dismiss action, since a violation
 * here isn't a state to clear, just a fact about what already happened.
 */
export const WorkflowSlaViolationsPanel: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const [items, setItems] = useState<WorkItemSlaViolation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await workflowRuntimeApi.listSlaViolations();
      setItems(result.items);
    } catch (e) {
      setError(formatDeleteErrorMessage(e, t, 'workflows.sla.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  /** A stored type without a translation shows as it is. */
  const typeLabel = (type: string): string => {
    const key = `workflows.form.type.${type}`;
    const label = t(key, { missing: 'silent' });
    return label && label !== key ? label : type;
  };

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  return (
    <FloatingPanelShell
      open={open}
      onClose={onClose}
      title={t('workflows.list.slaViolations')}
      titleIcon={<Clock className="h-4 w-4 text-amber-600" />}
      bounds={PANEL_BOUNDS}
      defaultWidth={620}
      defaultHeight={560}
      initialPosition="center"
      zIndexClassName="z-[93]"
    >
      <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-sm">
        <div className="flex items-start justify-between gap-3">
          <p className={`text-xs ${TEXT_SECONDARY_CLASS}`}>{t('workflows.sla.hint')}</p>
          <AppButton intent="secondary" size="sm" className="shrink-0" disabled={loading} onClick={() => void load()}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden />
            {t('actions.refresh')}
          </AppButton>
        </div>

        {error ? (
          <div role="alert">
            <QueryErrorPanel message={error} onRetry={() => { void load(); }} isRetrying={loading} />
          </div>
        ) : null}
        {loading && items.length === 0 && !error ? (
          <p role="status" className={`flex items-center justify-center gap-2 py-10 text-xs ${TEXT_MUTED_CLASS}`}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t('workflows.sla.loading')}
          </p>
        ) : null}
        {!loading && !error && items.length === 0 ? (
          <p className={`py-10 text-center text-xs ${TEXT_MUTED_CLASS}`}>{t('workflows.sla.empty')}</p>
        ) : null}

        {!error && items.length > 0 ? (
          <ul className={`divide-y border-t ${BORDER_DEFAULT_CLASS} ${DIVIDE_SUBTLE_CLASS}`}>
            {items.map((item) => (
              <li key={item.id} className="flex flex-col gap-1 py-2.5">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5">
                  <span className={`min-w-0 break-words text-sm font-semibold ${TEXT_STRONG_CLASS}`}><bdi>{item.titleText}</bdi></span>
                  <span className={`shrink-0 text-xs font-semibold ${item.breachKind === 'STILL_OPEN' ? 'text-rose-700' : 'text-amber-700'}`}>
                    {item.breachKind === 'STILL_OPEN' ? t('workflows.sla.stillOpen') : t('workflows.sla.completedLate')}
                  </span>
                </div>
                <div className={`flex flex-wrap gap-x-3 gap-y-0.5 text-xs ${TEXT_MUTED_CLASS}`}>
                  <span>{interpolateOperationsTemplate(t('workflows.sla.lateBy'), { duration: formatDuration(item.overdueMs, locale) })}</span>
                  <span>{interpolateOperationsTemplate(t('workflows.sla.due'), { date: formatDate(item.dueAt) })}</span>
                  {item.completedAt ? (
                    <span>{interpolateOperationsTemplate(t('workflows.sla.completed'), { date: formatDate(item.completedAt) })}</span>
                  ) : null}
                  <span>{typeLabel(item.workItemType)}</span>
                  <span>{interpolateOperationsTemplate(t('workflows.dossier.runNumber'), { id: item.workflowInstanceId })}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </FloatingPanelShell>
  );
};
