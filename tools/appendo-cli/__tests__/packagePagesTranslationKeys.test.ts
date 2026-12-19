/**
 * Guard: shipped private-vertical Designer pages must not hardcode UI text.
 *
 * Every visible string in a page's generated code (`companionTsx`) goes through
 * `culture.t("<key>")` (or a Designer `*TranslationKey` prop), and every key used
 * must have an `en` / `fa` / `ar` value in the private-vertical culture overlays
 * (`private-vertical.us.json` / `private-vertical.ir.json` / `private-vertical.iq.json`).
 *
 * Policy: docs/standards/ui-i18n.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IS_APPENDO_PLATFORM_REPO } from '../../../src/config/appEndoPlatformRepo';

const repoRoot = path.resolve(__dirname, '../../..');
const snapshotsDir = path.join(repoRoot, 'workspace/designer/snapshots/general');
const overlaysDir = path.join(repoRoot, 'src/core/system-extensions/culture-packs/overlays');

const SHIPPED_PAGE_DIR = /^draft-vertical-/;
const OVERLAY_KEY_PREFIX = /^(vertical|nav)\./;

/** JSX attributes whose string values are never shown to the user. */
const NON_TEXT_ATTRS = new Set([
  'className', 'type', 'value', 'id', 'name', 'href', 'variant', 'size', 'color', 'radius', 'gridQueryMode',
  'storePath', 'key', 'role', 'src', 'alt', 'testId', 'dataTestId', 'mode', 'icon', 'placement', 'orientation',
  'labelPlacement', 'selectionMode', 'autoComplete', 'inputMode', 'dir', 'target', 'rel', 'method', 'encType',
  'tabIndex', 'apiPath', 'field', 'fieldKey', 'sortField', 'columnKey', 'routePattern', 'to', 'layout', 'density',
  'align', 'justify', 'width', 'height',
]);

const looksLikeUiText = (text: string): boolean => (
  /[A-Za-z]{2}/.test(text)
  && !/^[a-z0-9_.\-/:*]+$/.test(text)
  && !/^(https?:|\/api|text-|bg-|h-|w-|flex|grid)/.test(text)
  && !/^[A-Z0-9_]+$/.test(text)
  && !/[{}()=;<>]/.test(text)
);

const componentBody = (tsx: string): string => {
  const start = tsx.indexOf('export const GeneratedComponent');
  if (start < 0) return '';
  const end = tsx.indexOf('\nexport default', start);
  return end < 0 ? tsx.slice(start) : tsx.slice(start, end);
};

const findHardcodedUiText = (tsx: string): string[] => {
  const body = componentBody(tsx);
  const hits: string[] = [];
  const push = (text: string) => { if (looksLikeUiText(text.trim())) hits.push(text.trim()); };
  for (const m of body.matchAll(/\b([a-zA-Z]+)=\{"((?:[^"\\]|\\.)*)"\}/g)) {
    if (!NON_TEXT_ATTRS.has(m[1])) push(m[2]);
  }
  for (const m of body.matchAll(/\?\s*"((?:[^"\\]|\\.)*)"\s*:/g)) push(m[1]);
  for (const m of body.matchAll(/([{,]\s*"?(?:label|title|description|placeholder|text|heading|emptyText|helperText|confirmLabel|cancelLabel)"?\s*:\s*)"((?:[^"\\]|\\.)*)"/g)) {
    const after = body.slice(m.index + m[0].length, m.index + m[0].length + 60);
    if (/^\s*,\s*"?[a-zA-Z]*TranslationKey"?\s*:/.test(after)) continue;
    push(m[2]);
  }
  for (const m of body.matchAll(/>[ \t]*([A-Za-z][^<>{}\n]*?)[ \t]*</g)) push(m[1]);
  for (const m of body.matchAll(/\s(aria-label|title|placeholder|label|data-page-guide-title|data-page-guide-hint|ariaLabel)="([^"]*)"/g)) {
    if (!/^[!-]/.test(m[2])) push(m[2]);
  }
  for (const m of body.matchAll(/"([a-zA-Z]*Toast|[a-zA-Z]*SuccessMessage|tooltip)"\s*:\s*"([^"]*)"/g)) push(m[2]);
  return hits;
};

const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;

const shippedPages = fs.readdirSync(snapshotsDir)
  .filter((dir) => SHIPPED_PAGE_DIR.test(dir))
  .filter((dir) => {
    if (!IS_APPENDO_PLATFORM_REPO) return true;
    return !dir.startsWith('draft-vertical-');
  })
  .map((dir) => {
    const snapshot = readJson(path.join(snapshotsDir, dir, 'latest.json'));
    return { dir, tsx: String(snapshot.companionTsx ?? '') };
  });

const overlays = IS_APPENDO_PLATFORM_REPO
  ? { en: {}, fa: {}, ar: {} }
  : {
    en: readJson(path.join(overlaysDir, 'private-vertical.us.json')),
    fa: readJson(path.join(overlaysDir, 'private-vertical.ir.json')),
    ar: readJson(path.join(overlaysDir, 'private-vertical.iq.json')),
  };

describe('shipped package pages use translation keys', () => {
  it('finds the shipped private-vertical pages', () => {
    if (IS_APPENDO_PLATFORM_REPO) {
      expect(shippedPages.length).toBe(0);
      return;
    }
    expect(shippedPages.filter((p) => p.dir.startsWith('draft-vertical-')).length).toBeGreaterThan(0);
  });

  it('flags hardcoded text in a sample page', () => {
    const sample = 'export const GeneratedComponent: React.FC = () => {\n  return <div placeholder={"Search things…"} aria-label="Things"><Icon /> Loading things…</div>;\n};';
    expect(findHardcodedUiText(sample)).toEqual(['Search things…', 'Loading things…', 'Things']);
    const keyed = 'export const GeneratedComponent: React.FC = () => {\n  return <div placeholder={culture.t("x.search")}>{culture.t("x.loading")}</div>;\n};';
    expect(findHardcodedUiText(keyed)).toEqual([]);
  });

  it.each(shippedPages.map((p) => [p.dir, p.tsx] as const))('%s has no hardcoded UI text', (_dir, tsx) => {
    expect(findHardcodedUiText(tsx)).toEqual([]);
  });

  it.each(shippedPages.map((p) => [p.dir, p.tsx] as const))('%s translation keys exist in en, fa and ar', (_dir, tsx) => {
    const keys = [...tsx.matchAll(/culture\.t\(\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]).filter((k) => OVERLAY_KEY_PREFIX.test(k));
    const missing = keys.flatMap((key) => (Object.entries(overlays)
      .filter(([, bundle]) => typeof bundle[key] !== 'string' || !(bundle[key] as string).trim())
      .map(([lang]) => `${lang}:${key}`)));
    expect(missing).toEqual([]);
  });
});
