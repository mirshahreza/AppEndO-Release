import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Starting the app runs these registry ensures on every boot. On the committed tree they must
// write nothing: no updatedAt bump in index.json, no reordered navigation items (git churn).

const repoRoot = process.cwd();

const snapshot = (dir: string): Map<string, string> => {
  const files = new Map<string, string>();
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'locks') continue;
        walk(full);
      } else if (entry.name.endsWith('.json')) {
        files.set(path.relative(dir, full), fs.readFileSync(full, 'utf8'));
      }
    }
  };
  walk(dir);
  return files;
};

const changedFiles = (before: Map<string, string>, after: Map<string, string>): string[] => {
  const names = new Set([...before.keys(), ...after.keys()]);
  return [...names].filter((name) => before.get(name) !== after.get(name)).sort();
};

describe('platform registry boot ensures are idempotent on the committed tree', () => {
  let originalCwd = '';
  let tempRoot = '';

  beforeEach(() => {
    originalCwd = process.cwd();
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-registry-idem-'));
    fs.cpSync(path.join(repoRoot, 'workspace/platform-registry'), path.join(tempRoot, 'workspace/platform-registry'), { recursive: true });
    fs.cpSync(path.join(repoRoot, 'src/config/platform-registry'), path.join(tempRoot, 'src/config/platform-registry'), { recursive: true });
    fs.mkdirSync(path.join(tempRoot, 'workspace/temp'), { recursive: true });
    process.chdir(tempRoot);
    vi.resetModules();
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('writes nothing on the first or second run', async () => {
    const registryDir = path.join(tempRoot, 'workspace/platform-registry');
    const committed = snapshot(registryDir);
    const { ensurePlatformRegistrySeed } = await import('../ensurePlatformRegistrySeed');
    const defaults = await import('../platformRegistryDefaults');
    const runBootEnsures = () => {
      ensurePlatformRegistrySeed();
      defaults.syncMissingPlatformRegistryDefaults();
      defaults.restoreCorePlatformRegistryArtifacts();
      defaults.ensureCoreStudioDevelopmentRegistryArtifacts();
      defaults.restoreCoreNavigationManifests();
    };

    runBootEnsures();
    const afterFirst = snapshot(registryDir);
    expect(changedFiles(committed, afterFirst)).toEqual([]);

    runBootEnsures();
    expect(changedFiles(afterFirst, snapshot(registryDir))).toEqual([]);
  });

  it('takes retired core pages out of an older live sidebar and keeps package items', async () => {
    const livePath = path.join(tempRoot, 'workspace/platform-registry/navigation/studio.json');
    type Item = { pageKey?: string; order?: number; separatorBefore?: boolean; children?: Item[] };
    type Manifest = { groups: Array<{ heading?: string | null; items: Item[] }> };
    const read = () => JSON.parse(fs.readFileSync(livePath, 'utf8')) as Manifest;
    const development = (manifest: Manifest) => manifest.groups.find((group) => group.heading === 'Development')!.items;

    const live = read();
    development(live).push({ pageKey: 'base-components', order: 4 }, { pageKey: 'sample-package-page', order: 90 });
    development(live).find((item) => item.pageKey === 'server-functions')!.children = [{ pageKey: 'api-talk' }, { pageKey: 'dev-reference' }];
    development(live).find((item) => item.pageKey === 'jobs')!.separatorBefore = true;
    fs.writeFileSync(livePath, JSON.stringify(live, null, 2));

    const defaults = await import('../platformRegistryDefaults');
    defaults.restoreCoreNavigationManifests();

    const items = development(read());
    const keys = items.map((item) => item.pageKey);
    expect(keys).not.toContain('base-components');
    expect(keys).toContain('sample-package-page');
    expect(items.find((item) => item.pageKey === 'server-functions')?.children).toBeUndefined();
    expect(items.find((item) => item.pageKey === 'jobs')?.separatorBefore).toBeUndefined();
  });
});
describe('navigation item order', () => {
  it('is unique inside each group, so a sort never swaps two items', () => {
    const duplicates: string[] = [];
    for (const dir of ['workspace/platform-registry/navigation', 'src/config/platform-registry/navigation']) {
      for (const name of fs.readdirSync(path.join(repoRoot, dir)).filter((file) => file.endsWith('.json'))) {
        const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, dir, name), 'utf8')) as {
          groups?: Array<{ heading?: string | null; items?: Array<{ pageKey?: string; order?: number }> }>;
        };
        for (const group of manifest.groups ?? []) {
          const seen = new Map<number, string>();
          for (const item of group.items ?? []) {
            if (typeof item.order !== 'number') continue;
            const other = seen.get(item.order);
            if (other) duplicates.push(`${dir}/${name} ${group.heading ?? '(top)'}: ${other} and ${item.pageKey} both order ${item.order}`);
            seen.set(item.order, String(item.pageKey));
          }
        }
      }
    }
    expect(duplicates).toEqual([]);
  });
});