import { gridActionsColumnWidthForOverlayLastColumn } from '../../shared/lib/gridRowActions';

/** Three icon tools (view, download, delete) — ui-grid §Actions column + last-column overlay inset. */
export const ACTION_COLUMN_WIDTH = gridActionsColumnWidthForOverlayLastColumn(3);

export const PACKAGE_GRID_VERSION_COLUMN_WIDTH = 96;
export const PACKAGE_GRID_CULTURE_PORTAL_COLUMN_WIDTH = 120;
export const PACKAGE_GRID_DEPENDENCY_COLUMN_WIDTH = 125;
/** Install/uninstall, repair, and repack share one column. */
export const PACKAGE_GRID_OPERATIONS_COLUMN_WIDTH = 300;

const packageGridColumnStyle = (width: number) =>
  ({
    width: `${width}px`,
    minWidth: `${width}px`,
    maxWidth: `${width}px`,
  }) as const;

/** Keeps Uninstall / Repair / Repack the same width, height, and type inside the operations group. */
export const PACKAGE_GRID_OPERATION_BUTTON_EXTRA_CLASS =
  'box-border h-7 min-h-7 shrink-0 min-w-[5rem] gap-1 px-1 text-[10px] leading-tight font-medium';
