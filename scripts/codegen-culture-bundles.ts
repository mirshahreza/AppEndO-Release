/**
 * Sync culture pack `bundle.ts` files with the English master (the `us` pack).
 *
 * The generated packs use the same sources the runtime uses for the repo base packs:
 * the `us` pack (`BUILTIN_TRANSLATION_MASTER_EN`) and the current `ir` / `iq`
 * `bundle.ts` files, then the pack's `locale.json` / `locale-*.json` overlays.
 *
 * Merge order for `ir` / `iq`:
 *   1. `us` / masterEn — new keys and English fallback
 *   2. existing `ir`/`iq` `bundle.ts` — keep translations already in the runtime pack
 *   3. `locale.json` / `locale-*.json` — explicit locale updates win
 *   4. `ALWAYS_ENGLISH_TRANSLATION_KEYS` stay English
 *
 * Key order is the existing bundle's order, then any new master keys in master sort
 * order, so a no-op run does not rewrite the file.
 *
 * Usage: npm run codegen:culture-bundles
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALWAYS_ENGLISH_TRANSLATION_KEYS } from '../src/core/culture/technicalCultureLabels';
import { BUILTIN_TRANSLATION_MASTER_EN, listMasterTranslationKeys } from '../src/core/culture/translations/masterEn';
import irBundle from '../src/core/system-extensions/culture-packs/ir/bundle.ts';
import iqBundle from '../src/core/system-extensions/culture-packs/iq/bundle.ts';
import usBundle from '../src/core/system-extensions/culture-packs/us/bundle.ts';

export const CULTURE_PACK_IDS = ['us', 'ir', 'iq'] as const;
export type CulturePackId = (typeof CULTURE_PACK_IDS)[number];

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const EXISTING_PACKS: Record<CulturePackId, Record<string, string>> = {
  us: usBundle,
  ir: irBundle,
  iq: iqBundle,
};

export function culturePackBundlePath(packId: CulturePackId, root = repoRoot): string {
  return path.join(root, 'src/core/system-extensions/culture-packs', packId, 'bundle.ts');
}

export function readLocaleOverlay(packId: 'ir' | 'iq', root = repoRoot): Record<string, string> {
  const packDir = path.join(root, 'src/core/system-extensions/culture-packs', packId);
  const merged: Record<string, string> = {};
  const candidates = ['locale.json', ...fs.readdirSync(packDir).filter((name) => /^locale-.+\.json$/.test(name))];

  for (const name of candidates) {
    const localePath = path.join(packDir, name);
    if (!fs.existsSync(localePath)) {
      continue;
    }
    try {
      Object.assign(merged, JSON.parse(fs.readFileSync(localePath, 'utf8')) as Record<string, string>);
    } catch {
      console.warn(`[codegen:culture-bundles] Failed to parse ${localePath}`);
    }
  }

  return merged;
}

/** Existing pack key order, then new master keys in master sort order. */
export function culturePackKeyOrder(existingKeys: string[], masterKeys: string[]): string[] {
  const masterSet = new Set(masterKeys);
  const seen = new Set<string>();
  const order: string[] = [];

  for (const key of existingKeys) {
    if (!masterSet.has(key) || seen.has(key)) {
      continue;
    }
    seen.add(key);
    order.push(key);
  }
  for (const key of masterKeys) {
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    order.push(key);
  }

  return order;
}

export function mergeCulturePackBundle(packId: CulturePackId, root = repoRoot): Record<string, string> {
  const masterKeys = listMasterTranslationKeys();
  const next: Record<string, string> = {};

  if (packId === 'us') {
    for (const key of masterKeys) {
      next[key] = BUILTIN_TRANSLATION_MASTER_EN[key];
    }
    return next;
  }

  const existing = EXISTING_PACKS[packId];
  const overlay = readLocaleOverlay(packId, root);

  for (const key of masterKeys) {
    if (ALWAYS_ENGLISH_TRANSLATION_KEYS.has(key)) {
      next[key] = BUILTIN_TRANSLATION_MASTER_EN[key];
      continue;
    }
    const localized = overlay[key]?.trim();
    if (localized) {
      next[key] = localized;
      continue;
    }
    const kept = existing[key]?.trim();
    if (kept) {
      next[key] = kept;
      continue;
    }
    next[key] = BUILTIN_TRANSLATION_MASTER_EN[key];
  }

  return next;
}

export function formatCulturePackBundleSource(bundle: Record<string, string>, keyOrder: string[]): string {
  const lines = keyOrder.map((key) => `  '${key}': ${JSON.stringify(bundle[key] ?? BUILTIN_TRANSLATION_MASTER_EN[key])},`);
  return `const bundle: Record<string, string> = {\n${lines.join('\n')}\n};\n\nexport default bundle;\n`;
}

export function generateCulturePackBundleSource(packId: CulturePackId, root = repoRoot): string {
  const keyOrder = culturePackKeyOrder(Object.keys(EXISTING_PACKS[packId]), listMasterTranslationKeys());
  return formatCulturePackBundleSource(mergeCulturePackBundle(packId, root), keyOrder);
}

export function writeCulturePackBundles(root = repoRoot): void {
  for (const id of CULTURE_PACK_IDS) {
    const bundlePath = culturePackBundlePath(id, root);
    fs.writeFileSync(bundlePath, generateCulturePackBundleSource(id, root), 'utf8');
    console.log(`[codegen:culture-bundles] ${id}/bundle.ts — ${listMasterTranslationKeys().length} keys`);
  }
}

const isCli = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  writeCulturePackBundles();
}
