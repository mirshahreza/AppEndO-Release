import { APPENDO_UI_RUNTIME_KEY, getPackageRuntime } from '@appendo/sdk';

const UI_EXPORT_NAMES = [
  'AppButton',
  'AppTableGrid',
  'ListPageShell',
  'ListPageToolbarFrame',
  'PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS',
  'PAGE_TOOLBAR_INNER_ROW_CLASS',
  'PAGE_TOOLBAR_MULTI_ROW_CLASS',
  'ToolbarFilterSelect',
  'ToolbarSearchInput',
  'UiInput',
  'useCulture',
] as const;

function readUiModule(): Record<string, unknown> {
  const mod = getPackageRuntime().AppInternalModules?.[APPENDO_UI_RUNTIME_KEY];
  if (!mod) {
    throw new Error('@appendo/ui is not installed on the package runtime.');
  }
  for (const name of UI_EXPORT_NAMES) {
    if (mod[name] == null) {
      throw new Error(`@appendo/ui is missing "${name}".`);
    }
  }
  return mod;
}

const ui = readUiModule();

export const AppButton = ui.AppButton;
export const AppTableGrid = ui.AppTableGrid;
export const ListPageShell = ui.ListPageShell;
export const ListPageToolbarFrame = ui.ListPageToolbarFrame;
export const PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS = ui.PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS;
export const PAGE_TOOLBAR_INNER_ROW_CLASS = ui.PAGE_TOOLBAR_INNER_ROW_CLASS;
export const PAGE_TOOLBAR_MULTI_ROW_CLASS = ui.PAGE_TOOLBAR_MULTI_ROW_CLASS;
export const ToolbarFilterSelect = ui.ToolbarFilterSelect;
export const ToolbarSearchInput = ui.ToolbarSearchInput;
export const UiInput = ui.UiInput;
export const useCulture = ui.useCulture;
