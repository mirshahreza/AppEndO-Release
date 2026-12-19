import fs from 'node:fs';
import path from 'node:path';

export type TranslationLayer = { name: string; locale: string; entries: Record<string, string> };
export type TranslationConflict = { locale: string; key: string; first: string; second: string };

/**
 * Fixed layering, the same on server and browser:
 * 1. platform, 2. product packages in dependency order, 3. product overrides,
 * 4. admin edits in the database (applied at runtime on top; no release removes them).
 * Between packages (layer 2), the same key with a different text is a conflict that stops the build.
 * Product overrides (layer 3) may change any key on purpose.
 */
export function composeTranslations(input: {
  platform: TranslationLayer[];
  packages: TranslationLayer[];
  product: TranslationLayer[];
}): { byLocale: Record<string, Record<string, string>>; conflicts: TranslationConflict[] } {
  const byLocale: Record<string, Record<string, string>> = {};
  const owner: Record<string, Record<string, string>> = {};
  const conflicts: TranslationConflict[] = [];
  const put = (layer: TranslationLayer, checkConflicts: boolean) => {
    const target = (byLocale[layer.locale] ??= {});
    const owners = (owner[layer.locale] ??= {});
    for (const [key, text] of Object.entries(layer.entries)) {
      if (checkConflicts && owners[key] && owners[key] !== 'platform' && target[key] !== text) {
        conflicts.push({ locale: layer.locale, key, first: owners[key], second: layer.name });
      }
      target[key] = text;
      owners[key] = layer.name;
    }
  };
  for (const l of input.platform) put(l, false);
  for (const l of input.packages) put(l, true);
  for (const l of input.product) put(l, false);
  return { byLocale, conflicts };
}

/** Read `<dir>/<locale>.json` files of one package or product (`i18n/fa.json`, `i18n/ar.json`, ...). */
export function readTranslationDir(name: string, dir: string): TranslationLayer[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^[a-z]{2}(-[A-Za-z]{2,4})?\.json$/.test(f)).sort().map((f) => ({
    name,
    locale: f.replace(/\.json$/, ''),
    entries: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Record<string, string>,
  }));
}
