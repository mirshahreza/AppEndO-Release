import React from 'react';

import { cn } from '../../lib/utils';
import type { FilterMatchLogic } from '../lib/filterMatchLogic';
import { ToolbarFilterSelect, type ToolbarFilterSelectOption } from './ToolbarFilterSelect';
import { TOOLBAR_FILTER_SELECT_LEGACY_MULTI_HOST_CLASS } from './surfaceClasses';

export type ToolbarFilterMultiSelectProps = {
  value: string;
  options: ReadonlyArray<ToolbarFilterSelectOption>;
  onChange: (value: string) => void;
  ariaLabel?: string;
  allLabel?: string;
  allOptionPrefixWithAriaLabel?: boolean;
  matchLogic?: FilterMatchLogic;
  onMatchLogicChange?: (value: FilterMatchLogic) => void;
  className?: string;
};

/**
 * Multi-select filter for legacy field-by-field rows — same {@link ToolbarFilterSelect} contract as toolbar filters.
 */
export const ToolbarFilterMultiSelect: React.FC<ToolbarFilterMultiSelectProps> = ({
  className,
  allOptionPrefixWithAriaLabel = false,
  ...props
}) => (
  <ToolbarFilterSelect
    {...props}
    multiple
    allOptionPrefixWithAriaLabel={allOptionPrefixWithAriaLabel}
    className={cn(TOOLBAR_FILTER_SELECT_LEGACY_MULTI_HOST_CLASS, className)}
  />
);