import React from 'react';

import { cn } from '../../lib/utils';
import { splitGridNewlineCellLines } from '../lib/gridCellLines';

export type GridStackedLinesTextAlign = 'start' | 'center';

export const GridStackedLinesCell: React.FC<{
  lines: readonly string[];
  className?: string;
  textAlign?: GridStackedLinesTextAlign;
}> = ({
  lines,
  className,
  textAlign = 'start',
}) => {
  if (lines.length === 0) {
    return null;
  }

  const centered = textAlign === 'center';

  return (
    <div
      className={cn(
        'flex min-w-0 w-full flex-col leading-snug',
        centered ? 'items-center text-center' : 'text-start',
        className,
      )}
    >
      {lines.map((line, index) => (
        <span
          key={`${index}-${line}`}
          className={cn(
            'block min-w-0 w-full text-xs font-normal text-slate-600',
            centered ? 'text-center' : 'text-start',
            index > 0 ? 'mt-0.5' : null,
          )}
        >
          {line}
        </span>
      ))}
    </div>
  );
};

export const GridNewlineStackedLinesCell: React.FC<{
  value: unknown;
  className?: string;
  textAlign?: GridStackedLinesTextAlign;
}> = ({
  value,
  className,
  textAlign,
}) => (
  <GridStackedLinesCell
    lines={splitGridNewlineCellLines(value)}
    className={className}
    textAlign={textAlign}
  />
);