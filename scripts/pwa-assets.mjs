#!/usr/bin/env node
// PWA icons for the AppEndO brand (npm run pwa:assets).
//
// The committed icons in public/assets/appendo/brand/ are the source of truth. The generator
// renders slightly different bytes on every machine, so running it straight into that folder
// (build:app does) left modified tracked files after every build. This wrapper generates into a
// temp folder and copies a file only when it is missing. Pass --force to replace the committed
// icons on purpose (after changing appendo-app-icon-light.svg).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const brandDir = path.join(root, 'public', 'assets', 'appendo', 'brand');
const sourceName = 'appendo-app-icon-light.svg';

export const PWA_ICON_FILES = [
  'apple-touch-icon-180x180.png',
  'favicon.ico',
  'maskable-icon-512x512.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-64x64.png',
];

/** Files to copy from the generated set: missing ones, or all of them with force. */
export function pwaIconsToWrite(existing, { force = false } = {}) {
  return PWA_ICON_FILES.filter((name) => force || !existing.has(name));
}

function main() {
  const force = process.argv.includes('--force');
  const existing = new Set(PWA_ICON_FILES.filter((name) => fs.existsSync(path.join(brandDir, name))));
  const toWrite = pwaIconsToWrite(existing, { force });
  if (toWrite.length === 0) {
    console.log('PWA icons are present; nothing to write (use --force to regenerate).');
    return 0;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-pwa-'));
  try {
    fs.copyFileSync(path.join(brandDir, sourceName), path.join(tmp, sourceName));
    const bin = path.join(root, 'node_modules', '@vite-pwa', 'assets-generator', 'bin', 'pwa-assets-generator.mjs');
    const run = spawnSync(process.execPath, [bin, '--preset', 'minimal-2023', path.join(tmp, sourceName)], {
      cwd: root,
      stdio: 'inherit',
    });
    if (run.status !== 0) return run.status ?? 1;
    for (const name of toWrite) {
      const generated = path.join(tmp, name);
      if (!fs.existsSync(generated)) {
        console.error(`pwa-assets: the generator did not produce ${name}`);
        return 1;
      }
      fs.copyFileSync(generated, path.join(brandDir, name));
      console.log(`pwa-assets: wrote ${name}`);
    }
    return 0;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
