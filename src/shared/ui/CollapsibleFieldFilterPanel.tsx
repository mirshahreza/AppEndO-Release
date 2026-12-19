import React from 'react';

import { cn } from '../../lib/utils';

const DEFAULT_PANEL_CLASS =
  'flex w-full max-w-none flex-col gap-0 border-t border-slate-200 bg-white px-0 py-0';
const DEFAULT_SECTION_CLASS = 'flex w-full min-w-0 flex-col gap-2';
const DEFAULT_FIELDS_HOST_CLASS = 'flex w-full min-w-0 flex-col gap-2 px-3 py-2';

export type CollapsibleFieldFilterPanelProps = {
  membershipRow?: React.ReactNode;
  fieldFilterRow?: React.ReactNode;
  panelClassName?: string;
  sectionClassName?: string;
  fieldFilterFieldsHostClassName?: string;
  'data-testid'?: string;
};

/**
 * Stacked secondary toolbar filter panel (membership row + field-filter host).
 */
export const CollapsibleFieldFilterPanel: React.FC<CollapsibleFieldFilterPanelProps> = ({
  membershipRow,
  fieldFilterRow,
  panelClassName,
  sectionClassName,
  fieldFilterFieldsHostClassName,
  'data-testid': dataTestId,
}) => {
  if (!membershipRow && !fieldFilterRow) {
    return null;
  }

  return (
    <div
      className={cn(DEFAULT_PANEL_CLASS, panelClassName)}
      data-testid={dataTestId}
    >
      {membershipRow ? (
        <div className={cn(DEFAULT_SECTION_CLASS, sectionClassName)}>{membershipRow}</div>
      ) : null}
      {fieldFilterRow ? (
        <div className={cn(DEFAULT_SECTION_CLASS, sectionClassName)}>
          <div
            className={cn(DEFAULT_FIELDS_HOST_CLASS, fieldFilterFieldsHostClassName)}
          >
            {fieldFilterRow}
          </div>
        </div>
      ) : null}
    </div>
  );
};