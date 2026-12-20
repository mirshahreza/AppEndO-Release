#!/usr/bin/env tsx
/**
 * Bundled extension package DB steps (monolith / product line only — not generated in AppEndO-Platform).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IS_APPENDO_PLATFORM_REPO } from '../../src/config/appEndoPlatformRepo';

export type BundledDbStep = { rel: string; content: string };

/** Platform repo: extension schema ships inside installed ZIPs only. */
export function buildBundledPackageDbSteps(_repoRoot: string): BundledDbStep[] {
  if (IS_APPENDO_PLATFORM_REPO) {
    return [];
  }
  return [];
}

const isMain = process.argv[1] != null && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isMain) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const step of buildBundledPackageDbSteps(repoRoot)) {
    const file = path.join(repoRoot, step.rel);
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
    if (current === step.content) continue;
    if (check) {
      stale += 1;
      console.error(`Stale bundled package DB step: ${step.rel}`);
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, step.content);
    console.log(`Wrote ${step.rel}`);
  }
  if (check && stale > 0) process.exit(1);
}