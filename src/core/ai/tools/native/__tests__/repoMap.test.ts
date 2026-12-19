import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { executeGetRepoMap, extractExportedSymbols } from '../repoMap';

/** The platform tree ships no package EndO may write, so the map runs on a small fixture repo. */
let fixtureRoot = '';
const writeFixture = (relativePath: string, content: string): void => {
  const absolute = path.join(fixtureRoot, relativePath);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content, 'utf8');
};

beforeAll(() => {
  fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'repo-map-'));
  writeFixture('packages/demo/package.appendo.json', '{ "id": "demo", "version": "0.1.0" }\n');
  writeFixture('packages/demo/ui/home.tsx', 'export const DemoHome = () => null;\n');
  writeFixture('src/core/ai/validation/check.ts', 'export const check = true;\n');
  writeFixture('products/readme.md', '# Products\n');
  vi.spyOn(process, 'cwd').mockReturnValue(fixtureRoot);
});

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
});

describe('get_repo_map (#201)', () => {
  it('lists packages and top-level areas with writability', async () => {
    const result = await executeGetRepoMap({});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as { packages: { id: string }[]; areas: { path: string; writable: boolean }[] };
    expect(data.packages.some((pkg) => pkg.id === 'demo')).toBe(true);
    expect(data.packages.some((pkg) => pkg.id === 'private-vertical')).toBe(false);
    expect(data.areas.find((area) => area.path === 'src')?.writable).toBe(false);
    expect(data.areas.find((area) => area.path === 'products')?.writable).toBe(true);
  });

  it('maps a scoped folder with exported symbols and its owning package', async () => {
    const result = await executeGetRepoMap({ scope: 'packages/demo', maxFiles: 400 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as { writable: boolean; owner?: string; files: { path: string; exports: string[] }[] };
    expect(data.writable).toBe(true);
    expect(data.owner).toBe('demo');
  });

  it('marks platform core folders read-only and refuses secrets', async () => {
    const core = await executeGetRepoMap({ scope: 'src/core/ai/validation' });
    expect(core.ok && (core.data as { writable: boolean }).writable).toBe(false);
    const secret = await executeGetRepoMap({ scope: '.env' });
    expect(secret.ok).toBe(false);
  });

  it('extracts exported symbols', () => {
    expect(extractExportedSymbols('export const a = 1;\nexport function b() {}\nexport type C = 1;\nconst d = 2;')).toEqual(['a', 'b', 'C']);
  });
});
