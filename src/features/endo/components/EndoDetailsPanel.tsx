import { X } from 'lucide-react';
import React, { useEffect, useMemo, useRef } from 'react';
import { cn } from '../../../lib/utils';
import { useEndoPanelDisplayName } from '../../../shared/ui/shell/endoDisplayNameContext';
import { resolveEndoLinkDetails, type EndoDetailSection, type EndoDiffLine } from '../lib/endoDetails';
import type { EndoCardStatus, EndoLinkRef, EndoRunData } from '../lib/endoLinks';

const STATUS_CLASS: Record<EndoCardStatus, string> = {
  ok: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  error: 'bg-rose-50 text-rose-700 border-rose-200',
  running: 'bg-sky-50 text-sky-700 border-sky-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
};

const STATUS_LABEL: Record<EndoCardStatus, string> = { ok: 'OK', error: 'Failed', running: 'Running', pending: 'Waiting for Accept' };

const DIFF_CLASS: Record<EndoDiffLine['kind'], string> = {
  add: 'bg-emerald-50 text-emerald-900',
  remove: 'bg-rose-50 text-rose-900',
  same: 'text-slate-600',
  skip: 'bg-slate-50 text-slate-500 italic',
};

const DIFF_MARK: Record<EndoDiffLine['kind'], string> = { add: '+', remove: '−', same: ' ', skip: '⋯' };

const Section: React.FC<{ section: EndoDetailSection }> = ({ section }) => (
  <section className="border-b border-slate-100 px-4 py-3" aria-label={section.title}>
    <h3 className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
      <span className="min-w-0 truncate">{section.title}</span>
      {section.kind === 'diff' ? (
        <span className="shrink-0 font-mono normal-case tracking-normal">
          <span className="text-emerald-700">+{section.added}</span> <span className="text-rose-700">−{section.removed}</span>
        </span>
      ) : null}
    </h3>
    {section.kind === 'facts' ? (
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {section.rows.map(([label, value], index) => (
          <React.Fragment key={`${label}-${index}`}>
            <dt className="text-slate-500">{label}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words text-slate-800">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
    ) : null}
    {section.kind === 'diff' ? (
      <div className="overflow-x-auto rounded border border-slate-200 font-mono text-[11px] leading-5" data-endo-diff="">
        {section.lines.length === 0 ? <div className="px-2 py-1 text-slate-500">No changes.</div> : null}
        {section.lines.map((line, index) => (
          <div key={index} className={cn('flex whitespace-pre', DIFF_CLASS[line.kind])} data-diff-kind={line.kind}>
            <span className="w-10 shrink-0 select-none pe-1 text-end text-slate-500">{line.oldLine ?? ''}</span>
            <span className="w-10 shrink-0 select-none pe-1 text-end text-slate-500">{line.newLine ?? ''}</span>
            <span className="w-4 shrink-0 select-none text-center">{DIFF_MARK[line.kind]}</span>
            <span className="pe-2">{line.text}</span>
          </div>
        ))}
      </div>
    ) : null}
    {section.kind === 'output' ? (
      <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] leading-5 text-slate-800">
        {section.text}
      </pre>
    ) : null}
    {section.kind === 'log' ? (
      <ol className="space-y-1 text-xs">
        {section.entries.map((entry) => (
          <li key={entry.id} className={cn('flex gap-2 rounded px-1.5 py-0.5', entry.current && 'bg-cyan-50 ring-1 ring-cyan-200')}>
            <span
              className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', entry.status === 'error' ? 'bg-rose-500' : entry.status === 'running' ? 'bg-sky-500' : 'bg-emerald-500')}
              aria-hidden="true"
            />
            <span className="shrink-0 font-mono text-slate-700">{entry.name}</span>
            <span className="min-w-0 break-words text-slate-500">{entry.summary}</span>
          </li>
        ))}
      </ol>
    ) : null}
  </section>
);

/**
 * #201 phase 1 — the full details side panel (layer 3) opened by clicking an `endo://` link.
 * Shows the full diff, full tool output and the run log from this run's data.
 */
export const EndoDetailsPanel: React.FC<{
  linkRef: EndoLinkRef;
  run: EndoRunData;
  onClose: () => void;
}> = ({ linkRef, run, onClose }) => {
  const details = useMemo(() => resolveEndoLinkDetails(linkRef, run), [linkRef, run]);
  const displayName = useEndoPanelDisplayName();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label={`${displayName} details: ${details.title}`}
      dir="ltr"
      data-endo-details=""
      className="fixed inset-y-0 end-0 z-[60] flex w-[min(640px,92vw)] flex-col border-s border-slate-200 bg-white text-left shadow-2xl shadow-slate-400/30"
    >
      <header className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{linkRef.type}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-sm font-medium text-slate-900">{details.title}</span>
        {details.status ? (
          <span className={cn('shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium', STATUS_CLASS[details.status])}>
            {STATUS_LABEL[details.status]}
          </span>
        ) : null}
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
        >
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!details.found ? <p className="px-4 py-3 text-xs italic text-slate-500">Not found in this run.</p> : null}
        {details.sections.map((section, index) => <Section key={`${section.kind}-${index}`} section={section} />)}
      </div>
    </aside>
  );
};
