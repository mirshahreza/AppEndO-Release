/**
 * Lucide icon chunk name.
 *
 * Icons the app actually imports stay with those modules (undefined), so a
 * letter bucket cannot pull the rest of the catalog into the first load.
 * Icons reached only through `lucide-react/dynamic` share a short lazy bucket.
 */
export function lucideIconManualChunk(
  moduleId: string,
  importers: readonly string[],
  dynamicImporters: readonly string[] = [],
): string | undefined {
  const normalized = moduleId.replace(/\\/g, '/');
  const icon = normalized.match(/\/lucide-react\/dist\/esm\/icons\/([a-z0-9-]+)\.js$/)?.[1];
  if (!icon) {
    return undefined;
  }

  const isDynamicCatalog = (importer: string): boolean => {
    const normalizedImporter = importer.replace(/\\/g, '/');
    return normalizedImporter.includes('/lucide-react/dynamic')
      || normalizedImporter.includes('/dynamicIconImports');
  };
  const staticImporters = importers.filter((importer) => !isDynamicCatalog(importer));
  if (staticImporters.length > 0) {
    return undefined;
  }
  const dynamicOnly = dynamicImporters.length > 0 || importers.some(isDynamicCatalog);
  if (!dynamicOnly) {
    return undefined;
  }
  return `lucide-lazy-${icon.slice(0, 2)}`;
}
