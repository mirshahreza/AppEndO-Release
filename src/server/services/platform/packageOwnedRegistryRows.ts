import { includePackageHostRow, packageInstalledDesignerPageOwners } from './installedPackageRuntime';

/** Package-owned registry rows appear only while that package runtime is enabled. */
export function includePackageOwnedRegistryRow(row: {
  ownerPackageId?: string | null;
  pageKey?: string | null;
  routePattern?: string | null;
}): boolean {
  return includePackageHostRow(row);
}

export function filterPackageOwnedRegistryRows<T extends { ownerPackageId?: string | null }>(
  rows: readonly T[],
): T[] {
  const designerOwners = packageInstalledDesignerPageOwners();
  return rows.filter((row) => includePackageHostRow(row, designerOwners));
}
