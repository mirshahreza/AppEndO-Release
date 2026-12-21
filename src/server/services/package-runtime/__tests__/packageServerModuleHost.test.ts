import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokenLegacyPrivateProductStem, tokenVpkgLegacyStem } from '../../../../../scripts/hygiene/verticalFootprintTokens.mjs';
import { PACKAGE_SERVER_HOST_MODULES } from '../packageServerModuleHost';

const repoRoot = path.resolve(__dirname, '../../../../..');
const keys = Object.keys(PACKAGE_SERVER_HOST_MODULES);

/**
 * Loads in the server bundle but not under vitest: it re-exports the Git package's code from package-staging,
 * which itself requires appendo-host modules. Removing platform imports of package-staging is step 7 of #111.
 */
const LOADS_ONLY_IN_THE_SERVER_BUNDLE = new Set(['src/server/services/platform/platformRuntimeConfig.service.ts']);

const PACKAGE_NAME_RE = new RegExp(`${tokenLegacyPrivateProductStem()}|${tokenVpkgLegacyStem()}|package-?staging`, 'i');

describe('PACKAGE_SERVER_HOST_MODULES', () => {
  it('names only files that exist in the repository', () => {
    const missing = keys.filter((key) => !fs.existsSync(path.join(repoRoot, key)));
    expect(missing).toEqual([]);
  });

  it('is sorted, so a new entry lands in one place', () => {
    expect(keys).toEqual([...keys].sort());
  });

  it('names no package by name and nothing under package-staging', () => {
    expect(keys.filter((key) => PACKAGE_NAME_RE.test(key))).toEqual([]);
  });

  it('loads every listed module', async () => {
    const failed: string[] = [];
    for (const [key, load] of Object.entries(PACKAGE_SERVER_HOST_MODULES)) {
      if (LOADS_ONLY_IN_THE_SERVER_BUNDLE.has(key)) continue;
      try {
        const mod = await load();
        if (!mod || typeof mod !== 'object') failed.push(`${key}: not a module`);
      } catch (error) {
        failed.push(`${key}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    expect(failed).toEqual([]);
  }, 120_000);
});

describe('resolveHostModuleLoader', () => {
  it('finds a module with or without its source extension', async () => {
    const { resolveHostModuleLoader } = await import('../packageServerModuleHost');
    const withExt = resolveHostModuleLoader('src/server/errors/HttpError.ts');
    expect(withExt).toBeDefined();
    expect(resolveHostModuleLoader('src/server/errors/HttpError')).toBe(withExt);
  });

  it('does not find a module that is not listed', async () => {
    const { resolveHostModuleLoader } = await import('../packageServerModuleHost');
    expect(resolveHostModuleLoader('src/server/bootstrap')).toBeUndefined();
    expect(resolveHostModuleLoader('src/server/errors/HttpError.js')).toBeUndefined();
  });
});
