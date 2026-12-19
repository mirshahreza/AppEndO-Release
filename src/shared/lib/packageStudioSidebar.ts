/**
 * Studio sidebar membership for packed package pages.
 * Editors, vocab catalogs, and comment lists belong in page chrome — not the main menu.
 */
export function isPackageStudioSidebarRoute(pageKey: string): boolean {
  const key = pageKey.trim().toLowerCase();
  if (!key) return false;
  if (key.includes('-editor')) return false;
  if (key.includes('-vocab-')) return false;
  if (/(^|-)comments$/.test(key)) return false;
  return true;
}

/** Settings stays last in a package Studio group. */
function isPackageStudioSettingsRoute(pageKey: string): boolean {
  return /(^|-)settings$/.test(pageKey.trim().toLowerCase());
}

export function sortPackageStudioSidebarItems<T extends { pageKey: string }>(items: readonly T[]): T[] {
  return [...items].sort((left, right) => {
    const leftSettings = isPackageStudioSettingsRoute(left.pageKey);
    const rightSettings = isPackageStudioSettingsRoute(right.pageKey);
    if (leftSettings === rightSettings) return 0;
    return leftSettings ? 1 : -1;
  });
}
