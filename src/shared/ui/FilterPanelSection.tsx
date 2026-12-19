import React from 'react';

import { cn } from '../../lib/utils';

export type FilterPanelSectionProps = {
  sectionKey: string;
  children: React.ReactNode;
  /** `data-legacy-filter-section` parity for private-vertical toolbar panels. */
  dataFilterSection?: string;
  sectionClassName?: string;
  hostClassName?: string;
};

/**
 * One row host inside a field-by-field filter stack (presentation-only shell).
 */
export const FilterPanelSection: React.FC<FilterPanelSectionProps> = ({
  sectionKey,
  children,
  dataFilterSection,
  sectionClassName,
  hostClassName,
}) => (
  <div
    className={cn('w-full min-w-0', sectionClassName)}
    data-legacy-filter-section={dataFilterSection ?? sectionKey}
  >
    <div className={cn('w-full min-w-0 px-3 py-2.5 sm:px-5 sm:py-3', hostClassName)}>
      {children}
    </div>
  </div>
);

export const FILTER_PANEL_STACK_INSET_CLASS = '-my-2.5 sm:-my-3';

export const FILTER_PANEL_SECTION_NESTED_HOST_CLASS = '!px-0';