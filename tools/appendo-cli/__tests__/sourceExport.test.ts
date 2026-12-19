import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadCatalog, requireProduct } from '../src/products';
import { exportSource, publicFiles, scrubSqlCommentLines, stripPackageBlocks } from '../src/sourceExport';
import { parseArgs } from '../src/util';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
const sh = (cwd: string, ...args: string[]) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
};
const write = (root: string, rel: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};

function fixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-export-'));
  dirs.push(base);
  const repo = path.join(base, 'repo');
  const remote = path.join(base, 'public.git');
  sh(base, 'init', '-q', '--bare', '-b', 'main', remote);
  fs.mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.email', 't@example.invalid');
  sh(repo, 'config', 'user.name', 't');
  const pkg = (id: string, pub: boolean, extra: Record<string, unknown> = {}) => write(repo, `packages/${id}/package.appendo.json`, JSON.stringify({ id, version: '1.0.0', public: pub, platform: '>=0', engine: 'sqlserver', ...extra }));
  pkg('base', true);
  pkg('secretpkg', false, { sources: ['src/secretpkg/**'], forbiddenTerms: ['secretpkg'] });
  write(repo, 'products/pub.product.json', JSON.stringify({ id: 'pub', version: '0.2.0', packages: ['base'], forbid: ['secretpkg'], target: { type: 'source-export', repo: 'owner/AppEndO-Release', exclude: ['plans/**'], build: '' } }));
  write(repo, 'products/priv.product.json', JSON.stringify({ id: 'priv', version: '0.1.0', packages: ['base', 'secretpkg'], target: { type: 'ssh', host: 'x' } }));
  write(repo, 'src/core/app.ts', 'export const a = 1;\n');
  write(repo, 'src/secretpkg/x.ts', 'export const s = 1;\n');
  write(repo, 'plans/internal.md', 'notes\n');
  write(repo, 'release-state/priv.json', '{}');
  sh(repo, 'add', '-A');
  sh(repo, 'commit', '-q', '-m', 'private history line');
  const env = { ...process.env, APPENDO_HOME: path.join(base, 'home'), APPENDO_EXPORT_REMOTE_PUB: remote };
  return { repo, remote, env };
}

describe('source-export (public edition)', () => {
  it('leaves out private packages, other products, release-state and excluded globs', () => {
    const { repo } = fixture();
    const catalog = loadCatalog(repo);
    expect(publicFiles(repo, catalog, requireProduct(catalog, 'pub')).sort()).toEqual(['packages/base/package.appendo.json', 'src/core/app.ts']);
  });

  it('pushes one snapshot commit with a short message and no private history; plan pushes nothing', async () => {
    const { repo, remote, env } = fixture();
    const catalog = loadCatalog(repo);
    const product = requireProduct(catalog, 'pub');
    const log: string[] = [];
    expect(await exportSource(catalog, product, parseArgs(['--plan']), { env, log: (s) => log.push(s) })).toBe(0);
    expect(spawnSync('git', ['--git-dir', remote, 'rev-parse', 'main'], { encoding: 'utf8' }).status).not.toBe(0);
    expect(await exportSource(catalog, product, parseArgs(['--yes']), { env, log: (s) => log.push(s) }), log.join('\n')).toBe(0);
    expect(sh(repo, '--git-dir', remote, 'log', '--format=%s', 'main')).toBe('pub v0.2.0');
    expect(sh(repo, '--git-dir', remote, 'ls-tree', '-r', '--name-only', 'main').split('\n').sort()).toEqual(['packages/base/package.appendo.json', 'products/pub.product.json', 'src/core/app.ts']);
    expect(await exportSource(catalog, product, parseArgs(['--yes']), { env, log: (s) => log.push(s) })).toBe(0);
    expect(sh(repo, '--git-dir', remote, 'rev-list', '--count', 'main')).toBe('1');
  });

  it('hard stop on a forbidden word or a secret; nothing pushed, values never printed', async () => {
    const { repo, remote, env } = fixture();
    const token = ['ghp', 'B'.repeat(36)].join('_');
    write(repo, 'src/core/leak.ts', `// uses secretpkg\nconst t = '${token}';\n`);
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-q', '-m', 'leak');
    const catalog = loadCatalog(repo);
    const log: string[] = [];
    expect(await exportSource(catalog, requireProduct(catalog, 'pub'), parseArgs(['--yes']), { env, log: (s) => log.push(s) })).toBe(2);
    const out = log.join('\n');
    expect(out).toMatch(/src\/core\/leak\.ts:2 \(GitHub token\)/);
    expect(out).toMatch(/src\/core\/leak\.ts: "secretpkg"/);
    expect(out).not.toContain(token);
    expect(spawnSync('git', ['--git-dir', remote, 'rev-parse', 'main'], { encoding: 'utf8' }).status).not.toBe(0);
  });

  it('leaves out the brand assets and platform-registry rows of a left-out package', () => {
    const { repo } = fixture();
    write(repo, 'public/assets/secretpkg/logo.png', 'png');
    write(repo, 'public/assets/workspace/portals/secretpkg/logo.webp', 'webp');
    write(repo, 'workspace/assets/portals/secretpkg/logo.jpg', 'jpg');
    write(repo, 'public/assets/base/logo.png', 'png');
    write(repo, 'workspace/platform-registry/page-modules/sp-list.json', JSON.stringify({ pageKey: 'sp-list', ownerPackageId: 'secretpkg' }));
    write(repo, 'workspace/platform-registry/route-bindings/7.json', JSON.stringify({ id: 7, pageKey: 'sp-list', ownerPackageId: 'secretpkg' }));
    write(repo, 'workspace/platform-registry/navigation/secretpkg.json', JSON.stringify({ id: 'secretpkg', ownerPackageId: 'secretpkg' }));
    write(repo, 'workspace/platform-registry/page-modules/base-home.json', JSON.stringify({ pageKey: 'base-home', ownerPackageId: 'base' }));
    write(repo, 'workspace/platform-registry/page-modules/core-home.json', JSON.stringify({ pageKey: 'core-home', ownerPackageId: null }));
    write(repo, 'workspace/platform-registry/route-bindings/8.json', JSON.stringify({ id: 8, ownerPackageId: 'not-a-package' }));
    write(repo, 'workspace/platform-registry/index.json', '{"schema":"x"}');
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-q', '-m', 'owned data');
    const catalog = loadCatalog(repo);
    const names = publicFiles(repo, catalog, requireProduct(catalog, 'pub'));
    expect(names).not.toContain('public/assets/secretpkg/logo.png');
    expect(names).not.toContain('public/assets/workspace/portals/secretpkg/logo.webp');
    expect(names).not.toContain('workspace/assets/portals/secretpkg/logo.jpg');
    expect(names).not.toContain('workspace/platform-registry/page-modules/sp-list.json');
    expect(names).not.toContain('workspace/platform-registry/route-bindings/7.json');
    expect(names).not.toContain('workspace/platform-registry/navigation/secretpkg.json');
    expect(names).toEqual(expect.arrayContaining([
      'public/assets/base/logo.png',
      'workspace/platform-registry/page-modules/base-home.json',
      'workspace/platform-registry/page-modules/core-home.json',
      'workspace/platform-registry/route-bindings/8.json',
      'workspace/platform-registry/index.json',
    ]));
  });

  // Built from parts so the export of this repo does not read these fixtures as real blocks.
  const block = (id: string, edge: 'start' | 'end') => `// ${'appendo'}-package:${id}:${edge}\n`;
  const buildMarker = (id: string, edge: 'start' | 'end') => `  // ${id}-product-${'exclude'}:${edge}\n`;

  it('drops package blocks and build-marker lines of left-out packages only', () => {
    const text = `a\n${block('secretpkg', 'start')}secret\n${block('secretpkg', 'end')}b\n${block('base', 'start')}base\n${block('base', 'end')}`
      + `${buildMarker('secretpkg', 'start')}${block('other', 'start')}other\n${block('other', 'end')}${buildMarker('secretpkg', 'end')}c\n`;
    const drop = (id: string) => id === 'secretpkg' || id === 'other';
    expect(stripPackageBlocks(text, drop)).toBe(`a\nb\n${block('base', 'start')}base\n${block('base', 'end')}c\n`);
    expect(stripPackageBlocks(text, () => false)).toBe(text);
  });

  it('stops on unbalanced or nested package blocks', () => {
    expect(() => stripPackageBlocks(`${block('a', 'start')}x\n`, () => true, 'f.ts')).toThrow(/f\.ts: package block a has no end/);
    expect(() => stripPackageBlocks(`${block('a', 'end')}`, () => true, 'f.ts')).toThrow(/ends without its start/);
    expect(() => stripPackageBlocks(`${block('a', 'start')}${block('b', 'start')}`, () => true, 'f.ts')).toThrow(/starts inside the open a block/);
  });

  it('the public copy loses the blocks of a left-out package; the private file is unchanged', async () => {
    const { repo, remote, env } = fixture();
    const source = `export const list = [\n  'core',\n${block('secretpkg', 'start')}  'secretpkg',\n${block('secretpkg', 'end')}];\n`;
    write(repo, 'src/core/list.ts', source);
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-q', '-m', 'blocks');
    const catalog = loadCatalog(repo);
    const log: string[] = [];
    expect(await exportSource(catalog, requireProduct(catalog, 'pub'), parseArgs(['--yes']), { env, log: (s) => log.push(s) }), log.join('\n')).toBe(0);
    expect(sh(repo, '--git-dir', remote, 'show', 'main:src/core/list.ts')).toBe("export const list = [\n  'core',\n];");
    expect(fs.readFileSync(path.join(repo, 'src/core/list.ts'), 'utf8')).toBe(source);
  });

  it('scrubs forbidden words from SQL comment lines only', () => {
    const sql = '-- Never run against the legacy secretpkg database.\nSELECT 1; -- secretpkg stays in code lines\n  --SecretPkg host\n';
    const result = scrubSqlCommentLines(sql, ['secretpkg']);
    expect(result.changed).toBe(2);
    expect(result.text).toBe('-- Never run against the legacy database.\nSELECT 1; -- secretpkg stays in code lines\n  -- host\n');
  });

  it('rewrites only the public copy of a listed checksummed SQL file', async () => {
    const { repo, remote, env } = fixture();
    const sql = '-- change 0001\n-- Refuses to run against the legacy secretpkg host\nALTER TABLE dbo.t ADD c INT NULL;\n';
    write(repo, 'changes/0001_core.sql', sql);
    write(repo, 'products/pub.product.json', JSON.stringify({ id: 'pub', version: '0.2.0', packages: ['base'], forbid: ['secretpkg'], target: { type: 'source-export', repo: 'owner/AppEndO-Release', exclude: ['plans/**'], build: '', scrubSqlComments: ['changes/0001_core.sql'] } }));
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-q', '-m', 'sql');
    const catalog = loadCatalog(repo);
    const log: string[] = [];
    expect(await exportSource(catalog, requireProduct(catalog, 'pub'), parseArgs(['--yes']), { env, log: (s) => log.push(s) }), log.join('\n')).toBe(0);
    expect(sh(repo, '--git-dir', remote, 'show', 'main:changes/0001_core.sql')).toBe('-- change 0001\n-- Refuses to run against the legacy host\nALTER TABLE dbo.t ADD c INT NULL;');
    expect(fs.readFileSync(path.join(repo, 'changes/0001_core.sql'), 'utf8')).toBe(sql);
    expect(log.join('\n')).toMatch(/1 comment line\(s\) neutralised in 1 checksummed SQL file/);
  });

  it('stops when a scrubSqlComments file is not in the public tree', async () => {
    const { repo, env } = fixture();
    write(repo, 'products/pub.product.json', JSON.stringify({ id: 'pub', version: '0.2.0', packages: ['base'], forbid: ['secretpkg'], target: { type: 'source-export', repo: 'owner/AppEndO-Release', build: '', scrubSqlComments: ['changes/9999_gone.sql'] } }));
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-q', '-m', 'stale');
    const catalog = loadCatalog(repo);
    await expect(exportSource(catalog, requireProduct(catalog, 'pub'), parseArgs(['--plan']), { env, log: () => undefined })).rejects.toThrow(/9999_gone\.sql is not in the public tree/);
  });

  it('leaves out shell-tool even when the product file does not list it', () => {
    const { repo } = fixture();
    write(repo, 'workspace/shell-tool/index.json', JSON.stringify({ connections: [] }));
    write(repo, 'src/core/ok.ts', 'export const n = 1;\n');
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-q', '-m', 'hub');
    const catalog = loadCatalog(repo);
    const names = publicFiles(repo, catalog, requireProduct(catalog, 'pub'));
    expect(names).not.toContain('workspace/shell-tool/index.json');
    expect(names).toContain('src/core/ok.ts');
  });

  it('hard-stops on a cipher blob, a personal mailbox or the known infrastructure host, and pushes nothing', async () => {
    const { repo, remote, env } = fixture();
    const cipher = 'Y2lwaGVyLXRleHQtZm9yLXRlc3Qtb25seQ==';
    const email = 'person@gmail.com'; // appendo-secret-scan: allow
    const host = ['185', '4', '115', '227'].join('.');
    write(repo, 'src/core/hub.json', JSON.stringify({ passwordCipher: { iv: 'aa', authTag: 'bb', ciphertext: cipher } }));
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-q', '-m', 'cipher');
    const log: string[] = [];
    expect(await exportSource(loadCatalog(repo), requireProduct(loadCatalog(repo), 'pub'), parseArgs(['--yes']), { env, log: (s) => log.push(s) })).toBe(2);
    const out = log.join('\n');
    expect(out).toMatch(/src\/core\/hub\.json:\d+ \(passwordCipher\)/);
    expect(out).not.toContain(cipher);
    expect(spawnSync('git', ['--git-dir', remote, 'rev-parse', 'main'], { encoding: 'utf8' }).status).not.toBe(0);

    const second = fixture();
    write(second.repo, 'src/core/note.md', `contact ${email}\nServer=${host}\n`);
    sh(second.repo, 'add', '-A');
    sh(second.repo, 'commit', '-q', '-m', 'hygiene');
    const log2: string[] = [];
    expect(await exportSource(loadCatalog(second.repo), requireProduct(loadCatalog(second.repo), 'pub'), parseArgs(['--yes']), { env: second.env, log: (s) => log2.push(s) })).toBe(2);
    const out2 = log2.join('\n');
    expect(out2).toMatch(/personal mailbox/);
    expect(out2).toMatch(/known infrastructure host/);
    expect(out2).not.toContain(email);
    expect(out2).not.toContain(host);
    expect(spawnSync('git', ['--git-dir', second.remote, 'rev-parse', 'main'], { encoding: 'utf8' }).status).not.toBe(0);
  });
});
