import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertBuildSourceRootIsSafe, defaultBuildSourceRoot, mainTreeRoot, prepareBuildSource } from '../src/buildSource';
import type { ProductFile } from '../src/products';

const git = (cwd: string, ...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8' });

describe('prepareBuildSource (private-vertical source snapshot)', () => {
  it('builds in the repo when the product has no snapshot', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-src-'));
    try {
      git(repo, 'init', '-q');
      fs.writeFileSync(path.join(repo, 'a.ts'), 'a');
      git(repo, 'add', '-A');
      const src = prepareBuildSource(repo, { id: 'demo' } as ProductFile);
      expect(src).toEqual({ root: repo, tracked: ['a.ts'], snapshot: false });
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('copies tracked files without optional-product/optional-product, strips marked blocks, adds local pack inputs and links node_modules', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-src-'));
    const repo = path.join(base, 'repo');
    const out = path.join(base, 'snap');
    try {
      const write = (rel: string, body: string) => { fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true }); fs.writeFileSync(path.join(repo, rel), body); };
      write('src/app.ts', "import a from './a';\n// private-vertical-product-exclude:start\nimport r from './optionalProductThing';\n// private-vertical-product-exclude:end\nexport default a;\n");
      write('src/features/optional-product/Page.tsx', 'optional-product');
      write('scripts/optional-product-phase1/x.sql', 'optional-product');
      write('package.json', JSON.stringify({ name: 'x', dependencies: { react: '1' } }));
      write('node_modules/react/index.js', 'r');
      write('workspace/designer/drafts/general/page.json', '{}');
      write('workspace/designer/drafts/general/optional-product-page.json', '{}');
      fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules/\nworkspace/designer/drafts/\n');
      git(repo, 'init', '-q');
      git(repo, 'add', '-A');
      const src = prepareBuildSource(repo, { id: 'private-vertical', sourceSnapshot: 'private-vertical' } as ProductFile, process.env, out);
      expect(src.snapshot).toBe(true);
      expect(src.root).toBe(out);
      expect(src.tracked.sort()).toEqual(['.gitignore', 'package.json', 'src/app.ts']);
      expect(fs.existsSync(path.join(out, 'src', 'features', 'optional-product'))).toBe(false);
      expect(fs.existsSync(path.join(out, 'scripts', 'optional-product-phase1'))).toBe(false);
      expect(fs.readFileSync(path.join(out, 'src', 'app.ts'), 'utf8')).toBe("import a from './a';\nexport default a;\n");
      expect(fs.existsSync(path.join(out, 'workspace', 'designer', 'drafts', 'general', 'page.json'))).toBe(true);
      expect(fs.existsSync(path.join(out, 'workspace', 'designer', 'drafts', 'general', 'optional-product-page.json'))).toBe(false);
      expect(fs.lstatSync(path.join(out, 'node_modules')).isSymbolicLink()).toBe(true);
      expect(fs.readFileSync(path.join(out, 'node_modules', 'react', 'index.js'), 'utf8')).toBe('r');
      expect(fs.existsSync(path.join(repo, 'src', 'features', 'optional-product', 'Page.tsx'))).toBe(true);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
describe('the build copy lives beside the main tree', () => {
  const real = (p: string) => fs.realpathSync(p);
  const setup = () => {
    const base = real(fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-beside-')));
    const main = path.join(base, 'AppEndO');
    fs.mkdirSync(main);
    git(main, 'init', '-q');
    fs.writeFileSync(path.join(main, 'a.txt'), 'a');
    git(main, 'add', '-A');
    git(main, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'x');
    const wt = path.join(base, 'AppEndO-wt');
    expect(git(main, 'worktree', 'add', '-q', '--detach', wt).status).toBe(0);
    return { base, main, wt };
  };

  it('is <parent of the main tree>/<main tree name>-build-<product>, the same from the main tree and from a linked worktree', () => {
    const { base, main, wt } = setup();
    try {
      expect(real(mainTreeRoot(wt))).toBe(main);
      const want = path.join(base, 'AppEndO-build-private-vertical');
      expect(defaultBuildSourceRoot(main, 'private-vertical', {})).toBe(want);
      expect(defaultBuildSourceRoot(wt, 'private-vertical', {})).toBe(want);
      expect(defaultBuildSourceRoot(wt, 'optional-product', {})).toBe(path.join(base, 'AppEndO-build-optional-product'));
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it('can be moved with APPENDO_BUILD_SRC_BASE, and is never under the appendo home', () => {
    const { base, main } = setup();
    try {
      const elsewhere = path.join(base, 'elsewhere');
      expect(defaultBuildSourceRoot(main, 'private-vertical', { APPENDO_BUILD_SRC_BASE: elsewhere })).toBe(path.join(elsewhere, 'AppEndO-build-private-vertical'));
      expect(defaultBuildSourceRoot(main, 'private-vertical', { APPENDO_HOME: path.join(base, 'home') })).not.toContain('home');
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it('refuses a root inside the repo, the repo itself, or a folder above it, before anything is deleted', () => {
    const { base, main, wt } = setup();
    try {
      for (const bad of [path.join(main, 'build-private-vertical'), main, wt, base, path.join(wt, 'x')]) expect(() => assertBuildSourceRootIsSafe(wt, bad)).toThrow(/Refusing to build/);
      expect(() => assertBuildSourceRootIsSafe(wt, path.join(base, 'AppEndO-build-private-vertical'))).not.toThrow();
      expect(() => prepareBuildSource(wt, { id: 'private-vertical', sourceSnapshot: 'private-vertical' } as ProductFile, {}, path.join(main, 'inside'))).toThrow(/inside the repository/);
      expect(fs.existsSync(path.join(main, 'a.txt'))).toBe(true);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });

  it('builds into the default folder beside the main tree when none is given', () => {
    const { base, main, wt } = setup();
    try {
      const src = prepareBuildSource(wt, { id: 'private-vertical', sourceSnapshot: 'private-vertical' } as ProductFile, {});
      expect(src.root).toBe(path.join(base, 'AppEndO-build-private-vertical'));
      expect(fs.readFileSync(path.join(src.root, 'a.txt'), 'utf8')).toBe('a');
      expect(src.root.startsWith(main + path.sep)).toBe(false);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
describe('stripForeignNames (snapshot build output)', () => {
  it('drops npm scripts naming another product and source maps, keeps dependencies', async () => {
    const { stripForeignNames } = await import('../src/artifact');
    const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-strip-'));
    try {
      fs.mkdirSync(path.join(stage, 'app', 'dist', 'assets'), { recursive: true });
      fs.writeFileSync(path.join(stage, 'app', 'package.json'), JSON.stringify({ scripts: { build: 'vite build', 'optional-product:pack': 'tsx x', 'test:ci': 'vitest src/features/optional-product-object-create' }, dependencies: { qrcode: '1' } }));
      fs.writeFileSync(path.join(stage, 'app', 'dist', 'server.cjs'), 'x');
      fs.writeFileSync(path.join(stage, 'app', 'dist', 'server.cjs.map'), 'optional-product');
      fs.writeFileSync(path.join(stage, 'app', 'dist', 'assets', 'a.js.map'), 'm');
      stripForeignNames(stage, ['optional-product', 'optional-product-']);
      expect(JSON.parse(fs.readFileSync(path.join(stage, 'app', 'package.json'), 'utf8'))).toEqual({ scripts: { build: 'vite build' }, dependencies: { qrcode: '1' } });
      expect(fs.existsSync(path.join(stage, 'app', 'dist', 'server.cjs'))).toBe(true);
      expect(fs.existsSync(path.join(stage, 'app', 'dist', 'server.cjs.map'))).toBe(false);
      expect(fs.existsSync(path.join(stage, 'app', 'dist', 'assets', 'a.js.map'))).toBe(false);
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  });
});