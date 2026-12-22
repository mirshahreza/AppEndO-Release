export const NAVIGATION_EDITOR_ID_CLASS =
  "flex h-8 min-w-0 flex-1 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-sm font-mono text-slate-700";

/** Edit manifest tree mode — property panel width (50% wider than the original 340px). */
export const NAVIGATION_EDITOR_SIDE_PANEL_CLASS =
  "flex w-full shrink-0 flex-col gap-3 overflow-y-auto border-t border-slate-200 bg-slate-50/40 p-4 md:w-[510px] md:max-w-[50%] md:border-s md:border-t-0";

export const NAV_DEFAULT_LABEL_COLOR = "text-text-nav";
export const NAV_DEFAULT_ICON_COLOR = "text-indigo-500";

const NAVIGATION_SORT_OPTIONS = [
  { value: "id", label: "Id" },
  { value: "groups", label: "Groups" },
  { value: "items", label: "Items" },
] as const;

export const NAVIGATION_SORT_FIELDS = NAVIGATION_SORT_OPTIONS.map(
  (option) => option.value,
);

const EMPTY_NAVIGATION_MANIFEST = {
  id: "",
  version: "1",
  groups: [],
} as const;
