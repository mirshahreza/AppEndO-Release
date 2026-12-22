import React, { useEffect, useState } from 'react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton } from '../../../shared/ui/AppButton';
import { AppToast } from '../../../shared/ui/AppToast';
import { HeaderHintTooltip } from '../../../shared/ui/SideHintTooltip';
import { useFeedbackAccess } from '../hooks/useFeedbackAccess';
import { useFeedbackFabHidden } from '../hooks/feedbackFabVisibility';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { cn } from '../../../lib/utils';
import { PAGE_GUIDE_EN } from '../../../core/culture/translations/pageGuideEn';
import { pageGuideChromeProps } from '../../../shared/ui/shell/pageGuide/pageGuideChrome';
import { ADMIN_SHELL_HEADER_ICON_BUTTON_CLASS } from '../../../shared/ui/surfaceClasses';
import { MessageSquarePlusIcon } from './feedbackEntryIcon';
import type { FeedbackSubmitDialogProps } from './FeedbackSubmitDialogForm';

export type { FeedbackSubmitDialogProps } from './FeedbackSubmitDialogForm';

type FeedbackEntryButtonProps = {
  pageKey?: string | null;
  variant: 'fab' | 'header';
  /** Toolbar layout uses AppButton sm utility instead of header chrome. */
  placement?: 'shell' | 'toolbar';
  /** Toolbar twin segment inside a shared chrome host — omits per-button intent border. */
  toolbarGrouped?: boolean;
  toolbarClassName?: string;
};

// Lazy: the actual dialog form (shared/ui + lucide-react heavy) only loads once a user opens it.
// See FeedbackSubmitDialogForm.tsx for why this file was split.
const FeedbackSubmitDialog = React.lazy(
  () => import('./FeedbackSubmitDialogForm').then((m) => ({ default: m.FeedbackSubmitDialog })),
) as React.FC<FeedbackSubmitDialogProps>;

export const FeedbackEntryButton: React.FC<FeedbackEntryButtonProps> = ({
  pageKey,
  variant,
  placement = 'shell',
  toolbarGrouped = false,
  toolbarClassName,
}) => {
  const culture = useOptionalCulture();
  const t = useOptionalCultureT();
  const access = useFeedbackAccess(pageKey);
  const viewportTier = useViewportTier();
  const fabHidden = useFeedbackFabHidden(variant === 'fab' && viewportTier === 'phone', pageKey);
  const [open, setOpen] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  useEffect(() => {
    if (!successToast) return undefined;
    const timer = window.setTimeout(() => setSuccessToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [successToast]);

  if (!culture) {
    return null;
  }

  const visible = placement === 'toolbar'
    ? access.showPageToolbar
    : variant === 'fab'
      ? access.showShellFab
      : access.showShellHeader;
  const title = t('pageGuide.chrome.feedback.title') || t('feedback.entry.tooltip');
  const hint = t('pageGuide.chrome.feedback.hint');

  if (!visible) {
    return null;
  }

  const triggerButton = placement === 'toolbar' ? (
    <AppButton
      type="button"
      intent={toolbarGrouped ? undefined : 'utility'}
      size="icon-md"
      className={toolbarClassName}
      onClick={() => setOpen(true)}
      aria-label={title}
      title={hint}
    >
      <MessageSquarePlusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
    </AppButton>
  ) : (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={title}
      {...pageGuideChromeProps((key) => t(key) || PAGE_GUIDE_EN[key] || key, 'feedback', 22)}
      className={cn(
        variant === 'fab'
          ? 'fixed bottom-6 end-6 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-slate-900 text-white shadow-lg transition hover:bg-slate-800 max-md:bottom-[calc(env(safe-area-inset-bottom)+6rem)] max-md:end-[max(1.5rem,calc(env(safe-area-inset-right)+0.75rem))]'
          : ADMIN_SHELL_HEADER_ICON_BUTTON_CLASS,
        fabHidden && 'invisible opacity-0',
      )}
    >
      <MessageSquarePlusIcon className="h-5 w-5" />
    </button>
  );

  return (
    <>
      {placement === 'toolbar' ? triggerButton : variant === 'header' ? (
        <HeaderHintTooltip title={title} hint={hint} tone="cyan">
          {triggerButton}
        </HeaderHintTooltip>
      ) : (
        triggerButton
      )}
      {open ? (
        <React.Suspense fallback={null}>
          <FeedbackSubmitDialog
            open={open}
            onClose={() => setOpen(false)}
            pageKey={pageKey}
            onSubmitted={() => setSuccessToast(t('feedback.submit.success'))}
          />
        </React.Suspense>
      ) : null}
      {successToast ? <AppToast type="success" text={successToast} /> : null}
    </>
  );
};
