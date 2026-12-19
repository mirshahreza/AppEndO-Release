import React from 'react';

import { cn } from '../../lib/utils';

export type StatusChipTone = 'amber' | 'emerald' | 'rose' | 'slate' | 'sky' | 'violet';

const STATUS_CHIP_TONE_CLASS: Record<StatusChipTone, string> = {
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  rose: 'border-rose-200 bg-rose-50 text-rose-900',
  slate: 'border-slate-200 bg-slate-50 text-slate-800',
  sky: 'border-sky-200 bg-sky-50 text-sky-900',
  violet: 'border-violet-200 bg-violet-50 text-violet-900',
};

export type StatusChipWithNestedDateProps = {
  statusLabel: string;
  tone?: StatusChipTone;
  /** Nested chip content (e.g. formatted date); host supplies formatting. */
  nestedContent?: React.ReactNode;
  className?: string;
};

/**
 * Pill status label with an optional nested inset chip (typically a date).
 */
export const StatusChipWithNestedDate: React.FC<StatusChipWithNestedDateProps> = ({
  statusLabel,
  tone = 'slate',
  nestedContent,
  className,
}) => {
  const resolvedTone = STATUS_CHIP_TONE_CLASS[tone] ? tone : 'slate';

  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 ps-2 pe-1 text-[11px] font-semibold leading-none',
        STATUS_CHIP_TONE_CLASS[resolvedTone],
        className,
      )}
    >
      <span className="truncate">{statusLabel}</span>
      {nestedContent ? (
        <span
          className={cn(
            'inline-flex shrink-0 items-center rounded-full border border-white/60 bg-white/90 px-1.5 py-0.5',
            'text-[10px] font-medium tabular-nums text-slate-700 shadow-xs',
          )}
        >
          {nestedContent}
        </span>
      ) : null}
    </span>
  );
};