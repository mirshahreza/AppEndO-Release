import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { assertPublicOssLexiconClean, findForbiddenLexiconMatches } from '../ossPublicLexicon';
import { applyOssSourcePostSanitize } from '../sanitizeOssSourceSnapshot';
import { collectStubExportNames } from '../ossExcludedModuleStubs';
import { copyReleaseCutSourceSnapshot } from '../releaseCutSourceSnapshot';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

describe('oss public lexicon', () => {
  it('detects forbidden terms', () => {
    expect(findForbiddenLexiconMatches('private-vertical product name').length).toBeGreaterThan(0);
    expect(findForbiddenLexiconMatches('platform only')).toHaveLength(0);
  });

  it('oss snapshot excludes hawiet*y paths and scrubs package.json', () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rcut-lex-'));
    const destRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rcut-lex-d-'));
    tempDirs.push(repoRoot, destRoot);

    fs.writeFileSync(path.join(repoRoot, 'package.json'), JSON.stringify({ scripts: { dev: 'x', 'vertical:phase1': 'y' } }), 'utf8');
    fs.mkdirSync(path.join(repoRoot, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'marker.txt'), 'ok', 'utf8');
    fs.mkdirSync(path.join(repoRoot, 'docs', 'packages', 'private-vertical'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'docs', 'packages', 'private-vertical', 'x.md'), 'secret', 'utf8');
    spawnSync('git', ['init'], { cwd: repoRoot, encoding: 'utf8' });
    spawnSync('git', ['add', '-A'], { cwd: repoRoot, encoding: 'utf8' });

    copyReleaseCutSourceSnapshot({
      repoRoot,
      destRoot,
      mode: 'oss',
      cloneProfileId: 'oss',
      sourceReadmeLines: ['test'],
    });

    const sourceRoot = path.join(destRoot, 'source');
    expect(fs.existsSync(path.join(sourceRoot, 'docs/packages/private-vertical'))).toBe(false);
    const pkg = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts['vertical:phase1']).toBeUndefined();
    expect(pkg.scripts.dev).toBe('x');

    assertPublicOssLexiconClean(destRoot, { includeDist: false });
  });

  it('replaces removed vertical modules with resolvable placeholders', async () => {
    expect(collectStubExportNames('export const Marker = 1;\nexport function run() { return 1; }\n')).toEqual({
      names: ['Marker', 'run'],
      hasDefault: false,
    });

    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rcut-stub-'));
    const destRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rcut-stub-d-'));
    tempDirs.push(repoRoot, destRoot);
    fs.writeFileSync(path.join(repoRoot, 'package.json'), JSON.stringify({ scripts: { dev: 'x' } }), 'utf8');
    fs.mkdirSync(path.join(repoRoot, 'src', 'domain', 'vertical'), { recursive: true });
    fs.writeFileSync(
      path.join(repoRoot, 'src', 'domain', 'vertical', 'marker.ts'),
      'export const Marker = 1;\nexport default function Page() { return null; }\n',
    );
    fs.mkdirSync(path.join(repoRoot, 'src', 'shared'), { recursive: true });
    fs.writeFileSync(
      path.join(repoRoot, 'src', 'domain', 'vertical', 'access.service.ts'),
      'export const allow = () => true;\n',
    );
    fs.writeFileSync(
      path.join(repoRoot, 'src', 'shared', 'keep.ts'),
      "import { Marker } from '../domain/vertical/marker';\nimport { allow } from '../domain/vertical/access.service';\nexport const value = Marker;\nexport const gate = allow;\n",
    );
    spawnSync('git', ['init'], { cwd: repoRoot, encoding: 'utf8' });
    spawnSync('git', ['add', '-A'], { cwd: repoRoot, encoding: 'utf8' });

    copyReleaseCutSourceSnapshot({
      repoRoot,
      destRoot,
      mode: 'oss',
      cloneProfileId: 'oss',
      sourceReadmeLines: ['test'],
    });

    const stubPath = path.join(destRoot, 'source', 'src', 'oss', 'excludedModuleStub.ts');
    const stub = fs.readFileSync(stubPath, 'utf8');
    expect(stub).toContain('export const Marker = makeExcludedStub("Marker");');
    expect(stub).toContain('export const allow = makeExcludedStub("allow");');
    expect(stub).not.toMatch(/private-vertical|vertical/i);
    expect(fs.existsSync(path.join(destRoot, 'source', 'src', 'domain', 'vertical', 'marker.ts'))).toBe(false);
    const kept = fs.readFileSync(path.join(destRoot, 'source', 'src', 'shared', 'keep.ts'), 'utf8');
    expect(kept).toContain('Marker');
    expect(kept).toContain('excludedModuleStub');
    expect(kept).not.toMatch(/private-vertical|vertical/i);
    const mod = await import(pathToFileURL(stubPath).href);
    expect(mod.Marker('users')).toBeUndefined();
    expect(mod.Marker('users') ?? 'en').toBe('en');
    expect([...mod.Marker]).toEqual([]);
    expect(mod.Marker.isReady()).toBe(false);
    expect(mod.Marker.collectRows()).toEqual([]);
    expect(mod.Marker.filterRows([{ id: 1 }])).toEqual([{ id: 1 }]);
  });
});