export const PACKAGE_UI_ROUTE_SURFACES = ['studio', 'personal', 'public'] as const;

export type PackageUiRouteSurface = (typeof PACKAGE_UI_ROUTE_SURFACES)[number];

export type PackagePersonalShortcut = {
  id: string;
  packageId: string;
  pageKey: string;
  labelKey: string;
  descriptionKey: string;
  icon: string;
  order: number;
};

export type PackagePublicPage = {
  packageId: string;
  pageKey: string;
  routePattern: string;
};

export const PACKAGE_PERSONAL_SHORTCUT_ICONS = [
  'table-2',
  'file-spreadsheet',
  'file-text',
  'notebook',
  'inbox',
  'braces',
] as const;

export type PackagePersonalShortcutIcon = (typeof PACKAGE_PERSONAL_SHORTCUT_ICONS)[number];

export const isPackagePersonalShortcutIcon = (value: string): value is PackagePersonalShortcutIcon => (
  (PACKAGE_PERSONAL_SHORTCUT_ICONS as readonly string[]).includes(value)
);

export const isPackageUiRouteSurface = (value: unknown): value is PackageUiRouteSurface => (
  typeof value === 'string' && (PACKAGE_UI_ROUTE_SURFACES as readonly string[]).includes(value)
);

export function buildPackagePageLoaderRef(packageId: string, pageKey: string): string {
  return `${packageId}:${pageKey}`;
}
