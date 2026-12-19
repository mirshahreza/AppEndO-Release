import React from 'react';
import type { ChangelogSection } from '../../shared/api/contracts/releaseInfo/types';
import {
  AppDialogShell,
  DialogBody,
  DialogPrimaryHeader,
} from '../../shared/ui/dialog';
import { cn } from '../../lib/utils';

type AboutChangelogDialogProps = {
  open: boolean;
  onClose: () => void;
  sections: ChangelogSection[];
  loading?: boolean;
};

export const AboutChangelogDialog: React.FC<AboutChangelogDialogProps> = ({
  open,
  onClose,
  sections,
  loading = false,
}) => (
  <AppDialogShell
    open={open}
    onClose={onClose}
    onBackdropClick={onClose}
    backdrop="admin"
    size="auto"
    ariaLabel="Changelog"
    shellClassName="w-[min(640px,calc(100vw-32px))]"
  >
    <DialogPrimaryHeader title="Changelog" onClose={onClose} dir="ltr" />
    <DialogBody outerClassName="!mx-0" innerClassName="!pt-2">
      <div dir="ltr" lang="en" className="max-h-[min(60vh,480px)] overflow-y-auto space-y-6 text-left">
        {loading ? <p className="text-sm text-slate-500">Loading…</p> : null}
        {!loading && sections.length === 0 ? (
          <p className="text-sm text-slate-500">No changelog sections yet.</p>
        ) : null}
        {sections.map((section) => (
          <article key={`${section.version}-${section.date}`} className="space-y-2">
            <h4 className="text-sm font-bold text-slate-900">
              {section.version}
              <span className="ml-2 font-normal text-slate-500">{section.date}</span>
            </h4>
            <pre
              className={cn(
                'whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700',
                'border-l-2 border-slate-200 pl-3',
              )}
            >
              {section.bodyMarkdown}
            </pre>
          </article>
        ))}
      </div>
    </DialogBody>
  </AppDialogShell>
);