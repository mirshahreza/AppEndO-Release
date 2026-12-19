import React from 'react';

import { cn } from '../../lib/utils';
import {
  FILTER_PANEL_SECTION_NESTED_HOST_CLASS,
  FILTER_PANEL_STACK_INSET_CLASS,
  FilterPanelSection,
} from './FilterPanelSection';

export type FieldRowsFilterStackRow = {
  key: string;
  content: React.ReactNode;
  gridClassName?: string;
  dataFilterSection?: string;
  sectionClassName?: string;
  hostClassName?: string;
};

export type FieldRowsFilterStackProps = {
  rows: readonly FieldRowsFilterStackRow[];
  className?: string;
  stackInsetClassName?: string;
  sectionHostClassName?: string;
  testId?: string;
};

/**
 * Vertical stack of filter rows (field-by-field toolbar mode). private-vertical passes legacy layout class names.
 */
export const FieldRowsFilterStack: React.FC<FieldRowsFilterStackProps> = ({
  rows,
  className,
  stackInsetClassName = FILTER_PANEL_STACK_INSET_CLASS,
  sectionHostClassName,
  testId = 'field-rows-filter-stack',
}) => (
  <div
    className={cn('flex w-full min-w-0 flex-col gap-0', stackInsetClassName, className)}
    data-testid={testId}
  >
    {rows.map((row) => (
      <FilterPanelSection
        key={row.key}
        sectionKey={row.key}
        dataFilterSection={row.dataFilterSection}
        sectionClassName={row.sectionClassName}
        hostClassName={cn(
          FILTER_PANEL_SECTION_NESTED_HOST_CLASS,
          sectionHostClassName,
          row.hostClassName,
        )}
      >
        {row.gridClassName ? (
          <div className={row.gridClassName}>{row.content}</div>
        ) : (
          row.content
        )}
      </FilterPanelSection>
    ))}
  </div>
);