import React from 'react';

import { cn } from '../../lib/utils';
import { readDocumentReadingDirection } from '../../core/culture/cultureShellDirection';

export type GridTwoPaneCellProps = {
  startPane: React.ReactNode;
  endPane: React.ReactNode;
  /** CSS grid-template-columns value for the two panes. */
  gridTemplateColumns: string;
  className?: string;
  startPaneClassName?: string;
  endPaneClassName?: string;
  textDirection?: 'ltr' | 'rtl' | 'culture';
};

const DEFAULT_END_PANE_CLASS = 'min-w-0 border-s border-slate-200/90 ps-3';

/**
 * Two-pane grid cell layout: start column + bordered end column (shared slots).
 */
export const GridTwoPaneCell: React.FC<GridTwoPaneCellProps> = ({
  startPane,
  endPane,
  gridTemplateColumns,
  className,
  startPaneClassName = 'min-w-0',
  endPaneClassName = DEFAULT_END_PANE_CLASS,
  textDirection = 'culture',
}) => {
  const dir = textDirection === 'culture' ? readDocumentReadingDirection() : textDirection;

  return (
    <div
      className={cn('grid w-full min-w-0 items-start gap-3 text-sm', className)}
      style={{ gridTemplateColumns }}
      dir={dir}
    >
      <div className={startPaneClassName}>{startPane}</div>
      <div className={cn(endPaneClassName)}>{endPane}</div>
    </div>
  );
};