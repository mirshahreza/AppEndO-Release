import React from 'react';

import { cn } from '../../lib/utils';
import { readDocumentReadingDirection } from '../../core/culture/cultureShellDirection';

export type GridDualColumnHeaderProps = {
  primaryLabel: React.ReactNode;
  secondaryLabel: React.ReactNode;
  className?: string;
  /** When `culture`, uses the active culture reading direction. */
  textDirection?: 'ltr' | 'rtl' | 'culture';
};

/**
 * Stacked two-line column header (primary title + divided secondary title).
 */
export const GridDualColumnHeader: React.FC<GridDualColumnHeaderProps> = ({
  primaryLabel,
  secondaryLabel,
  className,
  textDirection = 'culture',
}) => {
  const dir = textDirection === 'culture' ? readDocumentReadingDirection() : textDirection;

  return (
    <div
      className={cn('flex min-w-0 flex-col gap-1 text-start leading-snug', className)}
      dir={dir}
    >
      <span className="min-w-0 font-semibold">{primaryLabel}</span>
      <span className="min-w-0 border-t border-slate-200/90 pt-1 font-semibold">{secondaryLabel}</span>
    </div>
  );
};