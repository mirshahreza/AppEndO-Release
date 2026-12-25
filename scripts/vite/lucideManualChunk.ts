/**
 * Lucide icon chunk name.
 *
 * Icons named in code (`appIcons`) share one chunk. Left to themselves, each icon used by a
 * different set of pages became its own file, about 150 of them on the first open.
 * Other statically imported icons stay with their callers (undefined).
 * Icons reached only through `lucide-react/dynamic` share a short lazy bucket.
 */
export function lucideIconManualChunk(
  moduleId: string,
  importers: readonly string[],
  dynamicImporters: readonly string[] = [],
  appIcons: ReadonlySet<string> = new Set(),
): string | undefined {
  const normalized = moduleId.replace(/\\/g, '/');
  const icon = normalized.match(/\/lucide-react\/dist\/esm\/icons\/([a-z0-9-]+)\.m?js$/)?.[1];
  if (!icon) {
    return undefined;
  }
  if (appIcons.has(icon)) {
    return 'app-icons';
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
