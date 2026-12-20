import { gridActionsColumnWidthForOverlayLastColumn } from '../../shared/lib/gridRowActions';

/** OpenAPI JSON, Swagger UI and Test: three slots in the last (overlay-gutter) column. */
export const ACTION_COLUMN_WIDTH = gridActionsColumnWidthForOverlayLastColumn(3);

export const ACTION_BUTTON_BASE_CLASS =
  'h-5 w-5 inline-flex items-center justify-center rounded-sm transition-colors cursor-pointer disabled:opacity-100 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:text-slate-400 disabled:hover:bg-transparent';
