import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { List } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { useOptionalActiveStudioPageKey } from '../../../shared/context/ActiveStudioPageKeyContext';
import {
  useOptionalDialogFeedbackChromeSurfaceKey,
  useOptionalFeedbackSurface,
} from '../../../shared/context/FeedbackSurfaceContext';
import { AppButton } from '../../../shared/ui/AppButton';
import { AppToast } from '../../../shared/ui/AppToast';
import { useOptionalStudioPageTools } from '../../../shared/ui/shell/studioPageToolsContext';
import {
  ICON_ACTION_BUTTON_BASE_CLASS,
  ICON_ACTION_CANCEL_CLASS,
} from '../../../shared/ui/surfaceClasses';
import { PAGE_GUIDE_EN } from '../../../core/culture/translations/pageGuideEn';
import { useFeedbackAccess } from '../hooks/useFeedbackAccess';
import { MessageSquarePlusIcon } from './feedbackEntryIcon';
import type { FeedbackSubmitDialogProps } from './FeedbackSubmitDialogForm';

const FeedbackSubmitDialog = React.lazy(
  () => import('./FeedbackSubmitDialogForm').then((m) => ({ default: m.FeedbackSubmitDialog })),
) as React.FC<FeedbackSubmitDialogProps>;

const FeedbackPageCommentsDialog = React.lazy(
  () => import('./FeedbackPageCommentsDialog').then((m) => ({ default: m.FeedbackPageCommentsDialog })),
);

const WINDOW_CHROME_ICON_CLASS = 'h-4 w-4';

const windowChromeIconButtonClass = (accent: 'cyan' | 'indigo') => cn(
  ICON_ACTION_BUTTON_BASE_CLASS,
  'h-7 w-7',
  ICON_ACTION_CANCEL_CLASS,
  accent === 'cyan'
    ? 'text-cyan-800 hover:bg-cyan-50/90 hover:text-cyan-950'
    : 'text-indigo-800 hover:bg-indigo-50/90 hover:text-indigo-950',
);

/** Feedback submit + surface notes list for floating panels and modal headers (ghost icons). */
export const WindowChromeFeedbackButton: React.FC = () => {
  const t = useOptionalCultureT();
  const pageTools = useOptionalStudioPageTools();
  const activePageKey = useOptionalActiveStudioPageKey();
  const pageKey = pageTools?.pageKey ?? activePageKey;
  const access = useFeedbackAccess(pageKey);
  const surface = useOptionalFeedbackSurface();
  const dialogChromeSurfaceKey = useOptionalDialogFeedbackChromeSurfaceKey();
  const effectiveSurfaceKey = surface?.surfaceKey?.trim() || dialogChromeSurfaceKey || '';
  const [submitOpen, setSubmitOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const surfaceNotesListTitle = t('feedback.pageComments.listTitle');
  const surfaceNotesListHint = t('feedback.pageComments.listTooltip');
  const submitTitle = t('pageGuide.chrome.feedback.title') || t('feedback.entry.tooltip');
  const submitHint = t('pageGuide.chrome.feedback.hint')
    || PAGE_GUIDE_EN['pageGuide.chrome.feedback.hint'];

  useEffect(() => {
    if (!successToast) return undefined;
    const timer = window.setTimeout(() => setSuccessToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [successToast]);

  /** Dialog/floating hosts already opted in; do not re-apply shell placement policy here. */
  const showSubmit = access.canSubmit && access.showCommentAdd;
  const showNotesList = Boolean(
    access.showCommentList
    && (access.canSubmit || access.canViewInbox)
    && effectiveSurfaceKey,
  );

  if (!showSubmit && !showNotesList) {
    return null;
  }

  return (
    <>
      <div className="flex items-center gap-0.5">
        {showSubmit ? (
          <AppButton
            type="button"
            size="icon-sm"
            className={windowChromeIconButtonClass('cyan')}
            aria-label={submitTitle}
            title={submitHint}
            onClick={() => setSubmitOpen(true)}
          >
            <MessageSquarePlusIcon className={WINDOW_CHROME_ICON_CLASS} />
          </AppButton>
        ) : null}
        {showNotesList ? (
          <AppButton
            type="button"
            size="icon-sm"
            className={windowChromeIconButtonClass('indigo')}
            aria-label={surfaceNotesListTitle}
            title={surfaceNotesListHint}
            onClick={() => setNotesOpen(true)}
          >
            <List className={WINDOW_CHROME_ICON_CLASS} strokeWidth={2} />
          </AppButton>
        ) : null}
      </div>
      {submitOpen && typeof document !== 'undefined' ? createPortal(
        <React.Suspense fallback={null}>
          <FeedbackSubmitDialog
            open={submitOpen}
            onClose={() => setSubmitOpen(false)}
            pageKey={pageKey}
            onSubmitted={() => setSuccessToast(t('feedback.submit.success'))}
          />
        </React.Suspense>,
        document.body,
      ) : null}
      {notesOpen && pageKey && typeof document !== 'undefined' ? createPortal(
        <React.Suspense fallback={null}>
          <FeedbackPageCommentsDialog
            open={notesOpen}
            onClose={() => setNotesOpen(false)}
            pageKey={pageKey}
            surfaceKey={effectiveSurfaceKey || null}
          />
        </React.Suspense>,
        document.body,
      ) : null}
      {successToast ? <AppToast type="success" text={successToast} /> : null}
    </>
  );
};