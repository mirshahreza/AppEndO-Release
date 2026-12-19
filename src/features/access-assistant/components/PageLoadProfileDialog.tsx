import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertCircle,
  Braces,
  Check,
  Copy,
  Database,
  ExternalLink,
  Gauge,
  Info,
  Loader2,
  Monitor,
  Server,
} from 'lucide-react';
import {
  buildPageLoadProfileCoreMetrics,
  type PageLoadProfileCoreMetrics,
} from '../../../shared/lib/pageLoadProfile/buildCoreMetrics';
import { formatProfileDurationMs } from '../../../shared/lib/pageLoadProfile/buildPhaseRows';
import { serializePageLoadProfileExport } from '../../../shared/lib/pageLoadProfile/buildExportPayload';
import { openPageLoadProfileExportWindow } from '../../../shared/lib/pageLoadProfile/openExportJsonWindow';
import { PAGE_LOAD_PROFILE_COPY as COPY } from '../../../shared/lib/pageLoadProfile/pageLoadProfileCopy';
import {
  getPageLoadProfileSnapshot,
  materializePageLoadProfileForView,
  refreshPageLoadProfileSession,
} from '../../../shared/lib/pageLoadProfile/store';
import { normalizeProfilePath } from '../../../shared/lib/pageLoadProfile/normalizeProfilePath';
import { usePageLoadProfileSnapshot } from '../../../shared/lib/pageLoadProfile/usePageLoadProfileSnapshot';
import { AppButton, CreateEditModalShell } from '../../../shared/ui';
import { cn } from '../../../lib/utils';

type PageLoadProfileDialogProps = {
  open: boolean;
  onClose: () => void;
  pageKey?: string | null;
};

const ProfileColumnShell: React.FC<{
  icon: typeof Server;
  label: string;
  note: string;
  totalMs: number;
  accent: 'client' | 'server';
  children: React.ReactNode;
}> = ({ icon: Icon, label, note, totalMs, accent, children }) => (
  <section
    className={cn(
      'flex min-w-0 flex-col overflow-hidden rounded-lg border shadow-sm',
      accent === 'client' ? 'border-primary-200/90' : 'border-cyan-200/90',
    )}
  >
    <header
      className={cn(
        'border-b px-4 py-3',
        accent === 'client'
          ? 'border-primary-200/70 bg-gradient-to-br from-primary-subtle/40 to-white'
          : 'border-cyan-200/70 bg-gradient-to-br from-cyan-50/80 to-white',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md ring-1 ring-inset',
              accent === 'client'
                ? 'bg-primary-subtle/60 text-primary-700 ring-primary-200/80'
                : 'bg-cyan-100 text-cyan-800 ring-cyan-200/80',
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">{label}</div>
            <div className="text-[11px] text-slate-600">{note}</div>
          </div>
        </div>
        <div
          className={cn(
            'shrink-0 text-2xl font-bold tabular-nums',
            accent === 'client' ? 'text-primary-700' : 'text-cyan-900',
          )}
        >
          {formatProfileDurationMs(totalMs)}
        </div>
      </div>
    </header>
    <div className="min-h-0 flex-1 space-y-4 bg-white p-3">{children}</div>
  </section>
);

const PhaseDetailTable: React.FC<{
  rows: PageLoadProfileCoreMetrics['clientPhases'];
}> = ({ rows }) => {
  if (rows.length === 0) {
    return null;
  }
  return (
    <div className="overflow-auto rounded-md border border-slate-200">
      <table className="min-w-full divide-y divide-slate-200 text-xs">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            <th className="px-2.5 py-1.5 text-start font-semibold">{COPY.phaseColLabel}</th>
            <th className="px-2.5 py-1.5 text-end font-semibold">{COPY.phaseColMs}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="px-2.5 py-1.5 text-slate-800">
                <div>{row.label}</div>
                {row.detail ? (
                  <div className="text-[10px] text-slate-500">{row.detail}</div>
                ) : null}
              </td>
              <td className="whitespace-nowrap px-2.5 py-1.5 text-end tabular-nums font-semibold text-slate-900">
                {formatProfileDurationMs(row.durationMs)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const PageLoadProfileJsonToolbar: React.FC<{
  copyState: 'idle' | 'copied' | 'failed';
  windowState: 'idle' | 'failed';
  onCopyJson: () => void;
  onOpenJsonWindow: () => void;
}> = ({ copyState, windowState, onCopyJson, onOpenJsonWindow }) => (
  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-0.5" lang="en" dir="ltr">
    <p className="flex min-w-0 flex-1 items-center gap-2 text-xs text-slate-600">
      <Braces className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
      <span>{COPY.jsonHint}</span>
    </p>
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <AppButton intent="secondary" size="sm" onClick={onCopyJson}>
        <span className="inline-flex items-center gap-1.5">
          {copyState === 'copied' ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
          {copyState === 'copied' ? COPY.copiedJson : COPY.copyJson}
        </span>
      </AppButton>
      <AppButton intent="secondary" size="sm" onClick={onOpenJsonWindow}>
        <span className="inline-flex items-center gap-1.5">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          {COPY.viewJsonWindow}
        </span>
      </AppButton>
    </div>
    {copyState === 'failed' || windowState === 'failed' ? (
      <p className="flex w-full items-center gap-1.5 text-xs text-amber-800">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {copyState === 'failed' ? COPY.copyJsonFailed : COPY.viewJsonWindowFailed}
      </p>
    ) : null}
  </div>
);

const PageLoadProfileMetricsView: React.FC<{
  snapshot: NonNullable<ReturnType<typeof usePageLoadProfileSnapshot>>;
}> = ({ snapshot }) => {
  const metrics = useMemo(() => buildPageLoadProfileCoreMetrics(snapshot), [snapshot]);

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-primary-200/80 bg-gradient-to-br from-primary-subtle/35 via-white to-slate-50/80 px-4 py-3 shadow-sm">
        <p className="flex items-center gap-2 text-sm font-medium text-slate-800">
          {!metrics.isComplete ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary-600" aria-hidden />
          ) : (
            <Gauge className="h-4 w-4 shrink-0 text-primary-600" aria-hidden />
          )}
          {metrics.headline}
        </p>
        {!metrics.isComplete ? (
          <p className="mt-2 text-xs text-amber-800">{COPY.inProgressBanner}</p>
        ) : null}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ProfileColumnShell
          icon={Monitor}
          label={COPY.metricClient}
          note={COPY.metricClientNote}
          totalMs={metrics.clientMs}
          accent="client"
        >
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {COPY.columnClientDetails}
          </h4>
          <PhaseDetailTable rows={metrics.clientPhases} />
        </ProfileColumnShell>

        <ProfileColumnShell
          icon={Server}
          label={COPY.metricServer}
          note={COPY.metricServerNote}
          totalMs={metrics.serverMs}
          accent="server"
        >
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {COPY.columnServerDetails}
          </h4>
          <PhaseDetailTable rows={metrics.serverPhases} />

          <div>
            <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {COPY.apisHeading}
            </h4>
            {metrics.serverApiCalls.length === 0 ? (
              <p className="text-xs text-slate-500">{COPY.apisEmpty}</p>
            ) : (
              <div className="overflow-auto rounded-md border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-1.5 text-start font-semibold">{COPY.queriesColApi}</th>
                      <th className="px-2.5 py-1.5 text-end font-semibold">{COPY.apisColFetch}</th>
                      <th className="px-2.5 py-1.5 text-end font-semibold">{COPY.apisColHandler}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {metrics.serverApiCalls.map((call) => (
                      <tr key={`${call.path}-${call.callOrder}`}>
                        <td className="max-w-[12rem] truncate px-2.5 py-1.5 font-mono text-slate-700" title={call.path}>
                          {call.path.replace(/^\/api/, '')}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-end tabular-nums text-slate-800">
                          {formatProfileDurationMs(call.durationMs)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-end tabular-nums font-semibold text-cyan-900">
                          {formatProfileDurationMs(call.serverMs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div>
            <h4 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <Database className="h-3.5 w-3.5 text-cyan-700" aria-hidden />
              {COPY.queriesHeading}
            </h4>
            {metrics.databaseQueries.length === 0 ? (
              <p className="text-xs text-slate-500">{COPY.queriesEmpty}</p>
            ) : (
              <div className="max-h-64 overflow-auto rounded-md border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="sticky top-0 z-[1] bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-1.5 text-end font-semibold">{COPY.queriesColMs}</th>
                      <th className="px-2.5 py-1.5 text-start font-semibold">{COPY.queriesColApi}</th>
                      <th className="px-2.5 py-1.5 text-start font-semibold">{COPY.queriesColSql}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {metrics.databaseQueries.map((query) => (
                      <tr key={`${query.apiPath}-${query.callOrder}-${query.queryIndex}`}>
                        <td className="whitespace-nowrap px-2.5 py-1.5 text-end tabular-nums font-bold text-cyan-900">
                          {formatProfileDurationMs(query.ms)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-slate-600">
                          {query.apiPath.replace(/^\/api/, '')}
                        </td>
                        <td className="max-w-md px-2.5 py-1.5 font-mono text-[10px] text-slate-800" title={query.sql}>
                          {query.sql}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </ProfileColumnShell>
      </div>
    </div>
  );
};

export const PageLoadProfileDialog: React.FC<PageLoadProfileDialogProps> = ({
  open,
  onClose,
  pageKey,
}) => {
  const { pathname } = useLocation();
  const liveSnapshot = usePageLoadProfileSnapshot();
  const resolvedPageKey = pageKey?.trim() || liveSnapshot?.pageKey?.trim() || null;
  const [materializedSnapshot, setMaterializedSnapshot] = useState<ReturnType<typeof getPageLoadProfileSnapshot>>(null);
  const snapshot = materializedSnapshot ?? liveSnapshot;
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [windowState, setWindowState] = useState<'idle' | 'failed'>('idle');

  useLayoutEffect(() => {
    if (!open) {
      setMaterializedSnapshot(null);
      return;
    }
    const normalizedPath = normalizeProfilePath(pathname);
    const next = materializePageLoadProfileForView(normalizedPath, resolvedPageKey)
      ?? getPageLoadProfileSnapshot();
    setMaterializedSnapshot(next);
    refreshPageLoadProfileSession();
  }, [open, pathname, resolvedPageKey]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setCopyState('idle');
    setWindowState('idle');
  }, [open]);

  useEffect(() => {
    if (!open || !liveSnapshot) {
      return;
    }
    if (!materializedSnapshot || liveSnapshot.apiCalls.length > materializedSnapshot.apiCalls.length) {
      setMaterializedSnapshot(liveSnapshot);
    }
  }, [open, liveSnapshot, materializedSnapshot]);

  const exportJson = useMemo(
    () => (snapshot ? serializePageLoadProfileExport(snapshot) : ''),
    [snapshot],
  );

  const handleCopyJson = async (): Promise<void> => {
    if (!exportJson) {
      return;
    }
    try {
      await navigator.clipboard.writeText(exportJson);
      setCopyState('copied');
      setWindowState('idle');
    } catch {
      setCopyState('failed');
    }
  };

  const handleOpenJsonWindow = (): void => {
    if (!exportJson) {
      return;
    }
    const opened = openPageLoadProfileExportWindow(exportJson);
    setWindowState(opened ? 'idle' : 'failed');
    if (opened) {
      setCopyState('idle');
    }
  };

  if (!open) {
    return null;
  }

  const hasData = Boolean(snapshot && (snapshot.apiCalls.length > 0 || snapshot.revealedAtMs != null));

  return (
    <CreateEditModalShell
      onClose={onClose}
      title={(
        <span className="inline-flex items-center gap-2">
          <Gauge className="h-4 w-4 shrink-0 text-violet-600" aria-hidden />
          <span>{COPY.title}</span>
        </span>
      )}
      size="maximized"
      shellDirection="ltr"
      headerDirection="ltr"
      shellClassName="text-start"
      headerClassName="justify-between"
      metaBand={
        hasData ? (
          <PageLoadProfileJsonToolbar
            copyState={copyState}
            windowState={windowState}
            onCopyJson={() => {
              void handleCopyJson();
            }}
            onOpenJsonWindow={handleOpenJsonWindow}
          />
        ) : undefined
      }
      metaBandClassName="px-4 py-2 text-start"
      bodyClassName="min-h-0 flex-1 overflow-y-auto text-start"
    >
      <div className="space-y-4 text-sm text-slate-700" lang="en" dir="ltr">
        <p className="flex items-start gap-2 rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-slate-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" aria-hidden />
          <span>{COPY.hint}</span>
        </p>
        {hasData && snapshot ? (
          <PageLoadProfileMetricsView snapshot={snapshot} />
        ) : (
          <div className="flex items-center gap-3 rounded-lg border border-dashed border-violet-200 bg-violet-50/30 px-4 py-8 text-slate-600">
            <Gauge className="h-5 w-5 shrink-0 text-violet-600" aria-hidden />
            <span className="text-sm">{COPY.empty}</span>
          </div>
        )}
      </div>
    </CreateEditModalShell>
  );
};