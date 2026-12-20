import React from 'react';
import { cn } from '../../../lib/utils';
import { useSurfaceChrome } from '../SurfaceChromeContext';
import { DIALOG_ACTION_FOOTER_LAYOUT_CLASS, DIALOG_AUXILIARY_FOOTER_LAYOUT_CLASS } from '../surfaceClasses';

export type DialogFooterVariant = 'auxiliary' | 'action';

export type DialogFooterProps = {
  variant?: DialogFooterVariant;
  /** When true, omits top spacing so this footer sits flush against the footer above. */
  stacked?: boolean;
  /**
   * Auxiliary actions pinned to the logical start (Delete in edit, Reset, wizard Back).
   * `children` hold Cancel then the one primary at the end (`ui.dialog.footers`).
   */
  start?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

export const DialogFooter: React.FC<DialogFooterProps> = ({
  variant = 'action',
  stacked = false,
  start,
  children,
  className,
}) => {
  const chrome = useSurfaceChrome();
  const footerClassName = (() => {
    if (variant === 'auxiliary') {
      return cn(
        DIALOG_AUXILIARY_FOOTER_LAYOUT_CLASS,
        chrome.footer,
        !stacked && 'mt-2',
      );
    }
    return cn(
      DIALOG_ACTION_FOOTER_LAYOUT_CLASS,
      chrome.footer,
      !stacked && 'mt-2',
    );
  })();

  return (
    <div
      className={cn(footerClassName, className)}
      style={chrome.footerStyle}
    >
      {start != null ? (
        <div className="me-auto flex items-center gap-2" data-dialog-footer-start="">
          {start}
        </div>
      ) : null}
      {children}
    </div>
  );
};
