import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { List } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { useOptionalActiveStudioPageKey } from '../../../shared/context/ActiveStudioPageKeyContext';
import { useOptionalFeedbackSurface } from '../../../shared/context/FeedbackSurfaceContext';
import { AppToast } from '../../../shared/ui/AppToast';
import { NativeButton } from '../../../shared/ui/NativeButton';
import { PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS } from '../../../shared/ui/surfaceClasses';
import { PAGE_GUIDE_EN } from '../../../core/culture/translations/pageGuideEn';
import { useFeedbackAccess } from '../hooks/useFeedbackAccess';
import { useReportFeedbackToolbarEntry } from '../hooks/feedbackFabVisibility';
import { MessageSquarePlusIcon } from './feedbackEntryIcon';
import type { FeedbackSubmitDialogProps } from './FeedbackSubmitDialogForm';

const FeedbackSubmitDialog = React.lazy(
  () => import('./FeedbackSubmitDialogForm').then((m) => ({ default: m.FeedbackSubmitDialog })),
) as React.FC<FeedbackSubmitDialogProps>;

const FeedbackPageCommentsDialog = React.lazy(
  () => import('./FeedbackPageCommentsDialog').then((m) => ({ default: m.FeedbackPageCommentsDialog })),
);

/** Matches `VerticalPageContextHelpButton` shell — one h-8 chip, twin hits inside. */
const FEEDBACK_TOOLBAR_TWIN_SHELL = cn(
  'inline-flex h-8 shrink-0 overflow-hidden rounded-md',
  'border border-sky-200/90 bg-gradient-to-b from-white to-sky-50/80 shadow-xs',
);

const FEEDBACK_TOOLBAR_TWIN_HIT = cn(
  'inline-flex h-8 w-8 shrink-0 items-center justify-center p-0',
  'cursor-pointer border-0 bg-transparent text-xs font-semibold transition-colors',
  'hover:bg-white/70 disabled:cursor-not-allowed disabled:opacity-50',
);

type PageToolbarFeedbackActionsProps = {
  separatorBefore?: boolean;
  /** Vertical rule after the icon group (e.g. before page help “i”). */
  separatorAfter?: boolean;
  pageKey?: string | null;
};

export const PageToolbarFeedbackActions: React.FC<PageToolbarFeedbackActionsProps> = ({
  separatorBefore = true,
  separatorAfter = false,
  pageKey: pageKeyProp,
}) => {
  const t = useOptionalCultureT();
  const activePageKey = useOptionalActiveStudioPageKey();
  const pageKey = pageKeyProp ?? activePageKey;
  const surfaceNotesListTitle = t('feedback.pageComments.listTitle');
  const surfaceNotesListHint = t('feedback.pageComments.listTooltip');
  const twinGroupAria = t('feedback.entry.toolbarTwinGroup');
  const submitTitle = t('pageGuide.chrome.feedback.title') || t('feedback.entry.tooltip');
  const submitHint = t('pageGuide.chrome.feedback.hint')
    || PAGE_GUIDE_EN['pageGuide.chrome.feedback.hint'];
  const access = useFeedbackAccess(pageKey);
  const surface = useOptionalFeedbackSurface();
  const twinRef = useRef<HTMLDivElement>(null);
  useReportFeedbackToolbarEntry(twinRef, access.showPageToolbar);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  useEffect(() => {
    if (!successToast) return undefined;
    const timer = window.setTimeout(() => setSuccessToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [successToast]);

  if (!access.showPageToolbar) {
    return null;
  }

  return (
    <>
      {separatorBefore ? (
        <span className={PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS} aria-hidden />
      ) : null}
      <div ref={twinRef} className={FEEDBACK_TOOLBAR_TWIN_SHELL} role="group" aria-label={twinGroupAria}>
        {access.showCommentAdd ? (
          <NativeButton
            type="button"
            className={cn(FEEDBACK_TOOLBAR_TWIN_HIT, 'text-cyan-800 hover:bg-cyan-50/90')}
            aria-label={submitTitle}
            title={submitHint}
            onClick={() => setSubmitOpen(true)}
          >
            <MessageSquarePlusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </NativeButton>
        ) : null}
        {access.showCommentAdd && access.showCommentList ? (
          <span className="w-px shrink-0 self-stretch bg-sky-200/90" aria-hidden />
        ) : null}
        {access.showCommentList ? (
          <NativeButton
            type="button"
            className={cn(FEEDBACK_TOOLBAR_TWIN_HIT, 'text-indigo-800 hover:bg-indigo-50/90')}
            aria-label={surfaceNotesListTitle}
            title={surfaceNotesListHint}
            onClick={() => setNotesOpen(true)}
          >
            <List className="h-3.5 w-3.5 shrink-0" aria-hidden />
          </NativeButton>
        ) : null}
      </div>
      {separatorAfter ? (
        <span className={PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS} aria-hidden />
      ) : null}
      {submitOpen ? (
        <React.Suspense fallback={null}>
          <FeedbackSubmitDialog
            open={submitOpen}
            onClose={() => setSubmitOpen(false)}
            pageKey={pageKey}
            onSubmitted={() => setSuccessToast(t('feedback.submit.success'))}
          />
        </React.Suspense>
      ) : null}
      {notesOpen && pageKey && typeof document !== 'undefined' ? createPortal(
        <React.Suspense fallback={null}>
          <FeedbackPageCommentsDialog
            open={notesOpen}
            onClose={() => setNotesOpen(false)}
            pageKey={pageKey}
            surfaceKey={surface?.surfaceKey ?? null}
          />
        </React.Suspense>,
        document.body,
      ) : null}
      {successToast ? <AppToast type="success" text={successToast} /> : null}
    </>
  );
};