import * as React from 'react';
import { ArrowRight, Database, BarChart3 } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { TEXT_DEFAULT_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';

type BindingDataFlowHintProps = {
  /** Short translated label for the source, e.g. "List API". */
  sourceLabel: string;
  /** Short translated label for the target widget. */
  targetLabel: string;
  /** One-line translated explanation of what the mapping does. */
  description: string;
};

export const BindingDataFlowHint: React.FC<BindingDataFlowHintProps> = ({
  sourceLabel,
  targetLabel,
  description,
}) => (
  <div className="ps-[4px]">
    <div className={cn('flex flex-wrap items-center gap-2 text-sm font-semibold', TEXT_DEFAULT_CLASS)}>
      <span className="inline-flex items-center gap-1.5">
        <Database className="h-4 w-4 text-sky-600" aria-hidden />
        {sourceLabel}
      </span>
      <ArrowRight className="h-4 w-4 text-sky-600 rtl:rotate-180" aria-hidden />
      <span className="inline-flex items-center gap-1.5">
        <BarChart3 className="h-4 w-4 text-sky-600" aria-hidden />
        {targetLabel}
      </span>
    </div>
    <p className={cn('mt-1 text-sm', TEXT_SECONDARY_CLASS)}>{description}</p>
  </div>
);
