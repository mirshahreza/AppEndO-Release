import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

export const BUILTIN_PWA_ICON_MARKER = path.join('assets', 'appendo', 'brand', 'pwa-192x192.png');

/**
 * Locations that may hold shipped PWA icons in dev, production, and AppEndO-Release trees.
 * Production SPA static root is `cwd/dist`; release also keeps `source/public`.
 */
export function listBuiltinPwaMarkerPaths(cwd = process.cwd()): string[] {
  return [
    path.join(cwd, 'public', BUILTIN_PWA_ICON_MARKER),
    path.join(cwd, 'source', 'public', BUILTIN_PWA_ICON_MARKER),
    path.join(cwd, 'dist', BUILTIN_PWA_ICON_MARKER),
  ];
}

export function hasBuiltinPwaPublicAssets(cwd = process.cwd()): boolean {
  return listBuiltinPwaMarkerPaths(cwd).some((marker) => fs.existsSync(marker));
}

export function shouldInvokePwaAssetsNpmScript(cwd = process.cwd()): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return fs.existsSync(path.join(cwd, 'package.json'));
}

/** Generate default PNG icons in public/ when missing (fresh clone only — not on release trees). */
export function ensureBuiltinPwaPublicAssets(cwd = process.cwd()): void {
  if (hasBuiltinPwaPublicAssets(cwd)) {
    return;
  }

  if (!shouldInvokePwaAssetsNpmScript(cwd)) {
    console.info(
      '[AppEndO] Built-in PWA icons not found under public/, source/public/, or dist/; '
        + 'skipping npm run pwa:assets (production or no package.json).',
    );
    return;
  }

  try {
    console.log('[AppEndO] Generating built-in PWA icons (public/)…');
    execSync('npm run pwa:assets', { stdio: 'inherit', cwd });
  } catch {
    console.warn('[AppEndO] Missing built-in PWA icons in public/. Run: npm run pwa:assets');
  }
}