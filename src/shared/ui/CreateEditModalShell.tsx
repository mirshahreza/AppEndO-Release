import React from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import {
  AppDialogShell,
  DialogBand,
  DialogBody,
  DialogFooter,
  DialogPrimaryHeader,
} from './dialog';
import type { CreateEditModalSize, DialogBandTone, DialogBackdropBlur, DialogBackdropTint, DialogBackdropTransparency } from './surfaceClasses';
import { ICON_LABEL_ROW_CLASS } from './surfaceClasses';
import type { DialogBackdropProfile } from './dialog';
import type { SurfaceChromeProps } from './SurfaceChromeContext';
import {
  DialogFeedbackChromeSurfaceProvider,
  DialogFeedbackSurfaceEffect,
} from '../context/FeedbackSurfaceContext';

export type { CreateEditModalSize };

export type CreateEditModalShellProps = SurfaceChromeProps & {
  title: React.ReactNode;
  /** Icon before the title. Pass the bare icon; the shell sizes and colours it. */
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Auxiliary actions pinned to the logical start of the action footer (Delete in edit, Reset). */
  footerStart?: React.ReactNode;
  /** While a request runs: the close button, Escape and the backdrop stay off so its result is never missed. */
  closeDisabled?: boolean;
  /** Optional band between body and action footer (e.g. override policy). */
  auxiliaryFooter?: React.ReactNode;
  /** Optional band between auxiliary footer and action footer (e.g. repack summary note). */
  intermediateFooter?: React.ReactNode;
  /** Optional second header row (metadata); renders as a muted DialogBand below the primary header. */
  subtitle?: React.ReactNode;
  /** Secondary header band tone; defaults to `elevated` for contrast with the primary header. */
  subtitleTone?: DialogBandTone;
  /** Optional third header row below subtitle (e.g. primary form fields). */
  metaBand?: React.ReactNode;
  /** Third header band tone; defaults to `elevated`. */
  metaBandTone?: DialogBandTone;
  /** Optional fourth header row below metaBand (e.g. entity tabs / policy strip). */
  secondaryMetaBand?: React.ReactNode;
  /** Fourth header band tone; defaults to `elevated`. */
  secondaryMetaBandTone?: DialogBandTone;
  /** When false, omits the standard primary header. Default true. */
  showHeader?: boolean;
  /** Renders before the header close control (e.g. refresh + separator). */
  headerExtra?: React.ReactNode;
  /** When true (default), shows Studio tools in the dialog header when registered. */
  showStudioToolsMenu?: boolean;
  /** When true (default), shows feedback in the dialog header when registered. */
  showFeedbackButton?: boolean;
  /** Stable id for feedback surface scoping (defaults from ariaLabel / title). */
  feedbackSurfaceKey?: string;
  feedbackSurfaceLabel?: string;
  feedbackSurfacePageKey?: string | null;
  /** Preset width/height; `auto` sizes to content, `maximized` fills viewport with inset, `full` is edge-to-edge. */
  size?: CreateEditModalSize;
  /** Backdrop tint/blur profile; defaults to `admin`. */
  backdrop?: DialogBackdropProfile;
  /** When false, body outer slot stays plain white (better for full-height split panes). */
  gradient?: boolean;
  backdropClassName?: string;
  shellClassName?: string;
  /** Force LTR/RTL on the dialog panel (e.g. English developer tools on RTL mounts). */
  shellDirection?: 'ltr' | 'rtl';
  headerClassName?: string;
  headerDirection?: 'ltr' | 'rtl';
  subtitleClassName?: string;
  metaBandClassName?: string;
  secondaryMetaBandClassName?: string;
  bodyOuterClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  auxiliaryFooterClassName?: string;
  intermediateFooterClassName?: string;
  onBackdropClick?: () => void;
  /** When false, Escape does not dismiss the dialog. Default true. */
  closeOnEscape?: boolean;
  /** When false, hides the header close control. Default true. */
  showCloseButton?: boolean;
  /** Accessible name when `title` is not a string. */
  ariaLabel?: string;
  /** Render inside a relative ancestor — Base Components catalog preview. */
  contained?: boolean;
  backdropTint?: DialogBackdropTint;
  backdropBlur?: DialogBackdropBlur;
  backdropTransparency?: DialogBackdropTransparency;
};

export const CreateEditModalShell: React.FC<CreateEditModalShellProps> = ({
  title,
  icon,
  onClose,
  children,
  footer,
  footerStart,
  closeDisabled = false,
  auxiliaryFooter,
  intermediateFooter,
  subtitle,
  subtitleTone = 'elevated',
  metaBand,
  metaBandTone = 'elevated',
  secondaryMetaBand,
  secondaryMetaBandTone = 'elevated',
  showHeader = true,
  headerExtra,
  showStudioToolsMenu = true,
  showFeedbackButton = true,
  feedbackSurfaceKey,
  feedbackSurfaceLabel,
  feedbackSurfacePageKey = null,
  size = 'auto',
  gradient = false,
  backdrop = 'admin',
  backdropClassName,
  shellClassName,
  shellDirection,
  headerClassName,
  headerDirection,
  subtitleClassName,
  metaBandClassName,
  secondaryMetaBandClassName,
  bodyOuterClassName,
  bodyClassName,
  footerClassName,
  auxiliaryFooterClassName,
  intermediateFooterClassName,
  onBackdropClick,
  closeOnEscape = true,
  showCloseButton = true,
  ariaLabel,
  colorSource = 'accent',
  tone = 'slate',
  customColorHex,
  contained = false,
  backdropTint,
  backdropBlur,
  backdropTransparency,
}) => {
  const t = useOptionalCultureT();
  const resolvedSurfaceKey = feedbackSurfaceKey?.trim()
    || (typeof title === 'string' ? `modal:${title.trim()}` : ariaLabel ? `modal:${ariaLabel.trim()}` : '');
  const resolvedSurfaceLabel = feedbackSurfaceLabel
    ?? (typeof title === 'string' ? title : undefined);
  const chromeFeedbackSurfaceKey = showHeader && showFeedbackButton && resolvedSurfaceKey.trim()
    ? resolvedSurfaceKey.trim()
    : null;

  return (
  <AppDialogShell
    backdrop={backdrop}
    size={size}
    onClose={onClose}
    onBackdropClick={closeDisabled ? undefined : onBackdropClick}
    closeOnEscape={closeOnEscape && !closeDisabled}
    closeOnBackdrop={!closeDisabled}
    backdropClassName={backdropClassName}
    shellClassName={shellClassName}
    shellDirection={shellDirection}
    colorSource={colorSource}
    tone={tone}
    customColorHex={customColorHex}
    ariaLabel={ariaLabel ?? (typeof title === 'string' ? title : t('sharedUi.dialog.defaultLabel'))}
    contained={contained}
    backdropTint={backdropTint}
    backdropBlur={backdropBlur}
    backdropTransparency={backdropTransparency}
  >
    <DialogFeedbackChromeSurfaceProvider surfaceKey={chromeFeedbackSurfaceKey}>
    <DialogFeedbackSurfaceEffect
      enabled={showHeader && showFeedbackButton}
      surfaceKey={resolvedSurfaceKey}
      surfaceLabel={resolvedSurfaceLabel}
      pageKey={feedbackSurfacePageKey}
    />
    {showHeader ? (
      <DialogPrimaryHeader
        title={icon ? (
          <span className={ICON_LABEL_ROW_CLASS}>
            <span className="inline-flex shrink-0 text-indigo-600 [&_svg]:h-4 [&_svg]:w-4" aria-hidden>{icon}</span>
            <span className="min-w-0 truncate">{title}</span>
          </span>
        ) : title}
        onClose={onClose}
        showCloseButton={showCloseButton}
        closeDisabled={closeDisabled}
        headerExtra={headerExtra}
        showStudioToolsMenu={showStudioToolsMenu}
        showFeedbackButton={showFeedbackButton}
        className={headerClassName}
        dir={headerDirection}
      />
    ) : null}
    {subtitle != null ? (
      <DialogBand
        tone={subtitleTone}
        className={cn('min-w-0 overflow-hidden py-1.5 text-[11px] text-slate-600', subtitleClassName)}
      >
        {subtitle}
      </DialogBand>
    ) : null}
    {metaBand != null ? (
      <DialogBand
        tone={metaBandTone}
        className={cn('min-w-0 overflow-hidden py-1.5 text-[11px] text-slate-600', metaBandClassName)}
      >
        {metaBand}
      </DialogBand>
    ) : null}
    {secondaryMetaBand != null ? (
      <DialogBand
        tone={secondaryMetaBandTone}
        className={cn('min-w-0 overflow-hidden py-1.5 text-[11px] text-slate-600', secondaryMetaBandClassName)}
      >
        {secondaryMetaBand}
      </DialogBand>
    ) : null}
    <DialogBody
      gradient={gradient}
      // Plain (non-gradient) bodies still need flex-1 for tall max-h shells; ConfirmDialogShell
      // passes fill={false} so short confirms do not collapse.
      fill
      outerClassName={bodyOuterClassName}
      innerClassName={bodyClassName}
    >
      {children}
    </DialogBody>
    {auxiliaryFooter != null ? (
      <DialogFooter variant="auxiliary" className={auxiliaryFooterClassName}>
        {auxiliaryFooter}
      </DialogFooter>
    ) : null}
    {intermediateFooter != null ? (
      <DialogFooter
        variant="auxiliary"
        stacked={auxiliaryFooter != null}
        className={intermediateFooterClassName}
      >
        {intermediateFooter}
      </DialogFooter>
    ) : null}
    {footer != null || footerStart != null ? (
      <DialogFooter
        variant="action"
        stacked={auxiliaryFooter != null || intermediateFooter != null}
        start={footerStart}
        className={footerClassName}
      >
        {footer}
      </DialogFooter>
    ) : null}
    </DialogFeedbackChromeSurfaceProvider>
  </AppDialogShell>
  );
};
