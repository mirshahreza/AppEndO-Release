import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

const INDEX_ID = 'virtual:tabler-icons';
const BUCKET_ID = 'virtual:tabler-icon-bucket/';
const MAX_ICONS_PER_BUCKET = 100;

const stem = (iconName: string): string => iconName.replace(/^Icon/, '').toLowerCase();

/**
 * Icon names grouped by the shortest prefix that keeps a group small. One file per first letter was up
 * to 100 KB for a single menu icon; one loader per icon was a 1.2 MB list of loaders.
 */
export function tablerIconBuckets(iconNames: readonly string[], maxSize = MAX_ICONS_PER_BUCKET): Map<string, string[]> {
  const buckets = new Map<string, string[]>();
  const split = (names: readonly string[], prefixLength: number): void => {
    const groups = new Map<string, string[]>();
    for (const name of names) {
      const key = stem(name).slice(0, prefixLength);
      groups.set(key, [...(groups.get(key) ?? []), name]);
    }
    for (const [key, group] of groups) {
      const canSplit = group.some((name) => stem(name).length > prefixLength);
      if (group.length > maxSize && canSplit) {
        split(group, prefixLength + 1);
      } else {
        // A name that ends at this prefix shares the key with nobody: longer names moved on.
        buckets.set(key, [...(buckets.get(key) ?? []), ...group]);
      }
    }
  };
  split([...iconNames].sort(), 1);
  return buckets;
}

/**
 * Chunk name of a Tabler module, or undefined for any other module. Named chunks are left out of
 * Rollup's small-chunk merging, which takes many minutes with hundreds of extra files.
 */
export function tablerIconChunk(moduleId: string, importers: readonly string[]): string | undefined {
  const importedBy = (part: string): string | undefined => importers.find((importer) => importer.includes(part));
  if (moduleId.includes(BUCKET_ID)) return chunkOfBucket(moduleId);
  if (!moduleId.replace(/\\/g, '/').includes('@tabler/icons-react')) return undefined;
  // The built-in menu icons, and the factory every icon calls, are needed on the first open.
  if (!moduleId.includes('Icon') || importedBy('tablerMenuIcons')) return 'menu-icons';
  const bucket = importedBy(BUCKET_ID);
  return bucket ? chunkOfBucket(bucket) : undefined;
}

const chunkOfBucket = (moduleId: string): string => `tabler-icons-${moduleId.slice(moduleId.indexOf(BUCKET_ID) + BUCKET_ID.length)}`;

/** `virtual:tabler-icons`: every icon name, and `loadTablerIcon(name)` for one component. */
export function tablerIconBucketsPlugin(repoRoot: string): Plugin {
  const iconsDir = path.join(repoRoot, 'node_modules', '@tabler', 'icons-react', 'dist', 'esm', 'icons');
  let serving = false;
  let names: string[] | undefined;
  let buckets: Map<string, string[]> | undefined;
  const iconNames = (): string[] => names ??= fs.readdirSync(iconsDir)
    .filter((file) => /^Icon.*\.mjs$/.test(file))
    .map((file) => file.slice(0, -'.mjs'.length))
    .sort((left, right) => left.localeCompare(right));
  const iconFile = (name: string): string => JSON.stringify(`/node_modules/@tabler/icons-react/dist/esm/icons/${name}.mjs`);

  return {
    name: 'appendo-tabler-icon-buckets',
    configResolved(config) {
      serving = config.command === 'serve';
    },
    resolveId(id) {
      return id === INDEX_ID || id.startsWith(BUCKET_ID) ? `\0${id}` : null;
    },
    load(id) {
      if (id.startsWith(`\0${BUCKET_ID}`)) {
        buckets ??= tablerIconBuckets(iconNames());
        return (buckets.get(id.slice(BUCKET_ID.length + 1)) ?? [])
          .map((name) => `export { default as ${name} } from ${iconFile(name)};`)
          .join('\n');
      }
      if (id !== `\0${INDEX_ID}`) return null;
      const nameList = `export const iconNames = ${JSON.stringify(iconNames())};`;
      if (serving) {
        // Dev serves unbundled files: a bucket would be one request per icon in it.
        return [
          nameList,
          `const loaders = {${iconNames().map((name) => `${name}: () => import(${iconFile(name)})`).join(',')}};`,
          'export const loadTablerIcon = async (name) => (Object.hasOwn(loaders, name) ? (await loaders[name]()).default : null);',
        ].join('\n');
      }
      buckets ??= tablerIconBuckets(iconNames());
      const longest = Math.max(...[...buckets.keys()].map((key) => key.length));
      return [
        nameList,
        `const loaders = {${[...buckets.keys()].map((key) => `${JSON.stringify(key)}: () => import(${JSON.stringify(BUCKET_ID + key)})`).join(',')}};`,
        'export const loadTablerIcon = async (name) => {',
        "  const stem = name.replace(/^Icon/, '').toLowerCase();",
        `  for (let length = Math.min(stem.length, ${longest}); length > 0; length -= 1) {`,
        '    const key = stem.slice(0, length);',
        '    if (Object.hasOwn(loaders, key)) return (await loaders[key]())[name] ?? null;',
        '  }',
        '  return null;',
        '};',
      ].join('\n');
    },
  };
}
