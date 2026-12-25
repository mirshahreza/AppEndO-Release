import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORE_LIBRARY_PACKAGES } from '../../../../core/packages/developerLibraries';
import {
  createDeveloperLibrariesService,
  developerLibrariesNpmCacheDir,
  developerLibrariesNpmEnv,
  resolveNpmInvocation,
} from '../developerLibraries.service';

function makeRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-libs-'));
}

describe('DeveloperLibrariesService', () => {
  const roots: string[] = [];

  afterEach(() => {
    for (const root of roots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('lists host package.json dependencies as core', () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    fs.writeFileSync(
      path.join(projectRoot, 'package.json'),
      JSON.stringify({
        name: 'host',
        dependencies: { lodash: '^4.17.21', react: '^19.0.0' },
      }),
    );
    fs.mkdirSync(path.join(projectRoot, 'node_modules', 'lodash'), { recursive: true });
    fs.writeFileSync(
      path.join(projectRoot, 'node_modules', 'lodash', 'package.json'),
      JSON.stringify({ name: 'lodash', version: '4.17.21' }),
    );
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async () => ({ ok: true, stdout: '' }),
    });
    const lodash = service.list().find((item) => item.name === 'lodash');
    expect(lodash?.core).toBe(true);
    expect(lodash?.version).toBe('4.17.21');
  });

  it('lists core libraries with the core flag', () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async () => ({ ok: true, stdout: '' }),
    });
    const items = service.list();
    for (const name of CORE_LIBRARY_PACKAGES) {
      const row = items.find((item) => item.name === name);
      expect(row?.core).toBe(true);
    }
  });

  it('refuses to install a core library', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async () => ({ ok: true, stdout: '' }),
    });
    const result = await service.install('react');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.statusCode).toBe(409);
    }
  });

  it('refuses to upgrade a core library', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async () => ({ ok: true, stdout: '' }),
    });
    const result = await service.upgrade('react');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.statusCode).toBe(409);
    }
  });

  it('installs a non-core library through npm', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const calls: string[][] = [];
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async (args) => {
        calls.push(args);
        const libsRoot = path.join(projectRoot, 'packages-storage', 'libs');
        fs.mkdirSync(path.join(libsRoot, 'node_modules', 'xlsx'), { recursive: true });
        fs.writeFileSync(
          path.join(libsRoot, 'node_modules', 'xlsx', 'package.json'),
          JSON.stringify({ name: 'xlsx', version: '0.18.5' }),
        );
        const manifestPath = path.join(libsRoot, 'package.json');
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { dependencies: Record<string, string> };
        manifest.dependencies.xlsx = '^0.18.5';
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
        return { ok: true, stdout: '' };
      },
    });
    const result = await service.install('xlsx', '^0.18.5');
    expect(result.ok).toBe(true);
    expect(calls[0]?.[0]).toBe('install');
    expect(calls[0]).toContain('--ignore-scripts');
    expect(calls[0]?.slice(-2)).toEqual(['--', 'xlsx@^0.18.5']);
    if (result.ok) {
      expect(result.library.core).toBe(false);
      expect(result.library.name).toBe('xlsx');
    }
    const listed = service.list();
    expect(listed.some((row) => row.name === 'xlsx' && row.core === false)).toBe(true);
  });

  it('points npm cache at a writable packages-storage directory', () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const libsRoot = path.join(projectRoot, 'packages-storage', 'libs');
    const env = developerLibrariesNpmEnv(libsRoot, { HOME: '/opt/appendo' });
    const cacheDir = path.join(projectRoot, 'packages-storage', '.npm-cache');
    expect(developerLibrariesNpmCacheDir(libsRoot)).toBe(cacheDir);
    expect(env.npm_config_cache).toBe(cacheDir);
    expect(env.HOME).toBe('/opt/appendo');
    expect(fs.existsSync(cacheDir)).toBe(true);
  });

  it('gives npm no secrets of the server and never lets it run scripts (#327 P1)', () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    vi.stubEnv('APPENDO_TEST_SECRET', 'secret');
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example:8080');
    const env = developerLibrariesNpmEnv(path.join(projectRoot, 'packages-storage', 'libs'));
    vi.unstubAllEnvs();
    expect(env.APPENDO_TEST_SECRET).toBeUndefined();
    expect(env.HTTPS_PROXY).toBe('http://proxy.example:8080');
    expect(env.npm_config_ignore_scripts).toBe('true');
  });

  it.each(['git+https://host.example/x.git', 'https://host.example/x.tgz', 'file:../x', 'npm:other@1.0.0', 'latest', 'user/repo'])(
    'refuses %s as a library version (#327 P1)',
    async (range) => {
      const projectRoot = makeRoot();
      roots.push(projectRoot);
      const runNpm = vi.fn(async () => ({ ok: true as const, stdout: '' }));
      const service = createDeveloperLibrariesService({ projectRoot, runNpm });
      expect(await service.install('xlsx', range)).toMatchObject({ ok: false, statusCode: 400 });
      expect((await service.satisfy([{ name: 'xlsx', versionRange: range }])).ok).toBe(false);
      expect(await service.install('--global')).toMatchObject({ ok: false, statusCode: 400 });
      expect(runNpm).not.toHaveBeenCalled();
    },
  );

  it('names the version each library would get', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async (args) => (args.at(-2) === 'xlsx@^0.18.0'
        ? { ok: true, stdout: '["0.18.5", "0.18.10"]' }
        : { ok: false, error: 'offline' }),
    });
    const versions = await service.resolveVersions([{ name: 'xlsx', versionRange: '^0.18.0' }, { name: 'lodash' }]);
    expect([...versions]).toEqual([['xlsx', '0.18.10'], ['lodash', null]]);
  });

  it('satisfies core library declarations without npm', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const calls: string[][] = [];
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async (args) => {
        calls.push(args);
        return { ok: true, stdout: '' };
      },
    });
    const result = await service.satisfy([{ name: 'react' }]);
    expect(result.ok).toBe(true);
    expect(calls).toEqual([]);
  });

  it('stops package library satisfy when npm install fails', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async () => ({ ok: false, error: 'network down' }),
    });
    const result = await service.satisfy([{ name: 'xlsx', versionRange: '^0.18.5' }]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.details?.[0]).toContain('xlsx');
    }
  });

  it('marks core packages in registry search hits from the platform lock list', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const service = createDeveloperLibrariesService({
      projectRoot,
      searchRegistry: async () => [
        { name: 'react', version: '19.0.0', description: 'ui', core: false },
        { name: 'xlsx', version: '0.18.5', description: 'sheets', core: false },
      ],
    });
    const hits = await service.search('re');
    expect(hits.find((hit) => hit.name === 'react')?.core).toBe(true);
    expect(hits.find((hit) => hit.name === 'xlsx')?.core).toBe(false);
  });

  it('refuses uninstall when an installed package still declares the library', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async () => {
        const libsRoot = path.join(projectRoot, 'packages-storage', 'libs');
        fs.mkdirSync(path.join(libsRoot, 'node_modules', 'xlsx'), { recursive: true });
        fs.writeFileSync(
          path.join(libsRoot, 'node_modules', 'xlsx', 'package.json'),
          JSON.stringify({ name: 'xlsx', version: '0.18.5' }),
        );
        const manifestPath = path.join(libsRoot, 'package.json');
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { dependencies: Record<string, string> };
        manifest.dependencies.xlsx = '^0.18.5';
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
        return { ok: true, stdout: '' };
      },
    });
    const installed = await service.install('xlsx', '^0.18.5');
    expect(installed.ok).toBe(true);

    const originalList = service.list.bind(service);
    service.list = () => originalList().map((row) => (
      row.name === 'xlsx' ? { ...row, requestedBy: ['shop'] } : row
    ));

    const result = await service.uninstall('xlsx');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.statusCode).toBe(409);
      expect(result.error).toContain('shop');
    }
  });

  it('installs package libraries into libs even when host node_modules already has them', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    fs.writeFileSync(
      path.join(projectRoot, 'package.json'),
      JSON.stringify({
        name: 'host',
        dependencies: { lodash: '^4.17.21' },
      }),
    );
    fs.mkdirSync(path.join(projectRoot, 'node_modules', 'lodash'), { recursive: true });
    fs.writeFileSync(
      path.join(projectRoot, 'node_modules', 'lodash', 'package.json'),
      JSON.stringify({ name: 'lodash', version: '4.17.21' }),
    );
    const calls: string[][] = [];
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async (args) => {
        calls.push(args);
        const libsRoot = path.join(projectRoot, 'packages-storage', 'libs');
        fs.mkdirSync(path.join(libsRoot, 'node_modules', 'lodash'), { recursive: true });
        fs.writeFileSync(
          path.join(libsRoot, 'node_modules', 'lodash', 'package.json'),
          JSON.stringify({ name: 'lodash', version: '4.17.21' }),
        );
        const manifestPath = path.join(libsRoot, 'package.json');
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { dependencies: Record<string, string> };
        manifest.dependencies.lodash = '^4.17.21';
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
        return { ok: true, stdout: '' };
      },
    });
    const result = await service.satisfy([{ name: 'lodash', versionRange: '^4.17.21' }]);
    expect(result.ok).toBe(true);
    expect(calls[0]?.[0]).toBe('install');
    expect(calls[0]?.at(-1)).toBe('lodash@^4.17.21');
  });

  it('prunes unreferenced developer libraries from libs', async () => {
    const projectRoot = makeRoot();
    roots.push(projectRoot);
    const calls: string[][] = [];
    const service = createDeveloperLibrariesService({
      projectRoot,
      runNpm: async (args) => {
        calls.push(args);
        const libsRoot = path.join(projectRoot, 'packages-storage', 'libs');
        const pkgDir = path.join(libsRoot, 'node_modules', 'xlsx');
        const manifestPath = path.join(libsRoot, 'package.json');
        if (args[0] === 'install') {
          fs.mkdirSync(pkgDir, { recursive: true });
          fs.writeFileSync(
            path.join(pkgDir, 'package.json'),
            JSON.stringify({ name: 'xlsx', version: '0.18.5' }),
          );
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { dependencies: Record<string, string> };
          manifest.dependencies.xlsx = '^0.18.5';
          fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
        } else if (args[0] === 'uninstall') {
          fs.rmSync(pkgDir, { recursive: true, force: true });
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { dependencies: Record<string, string> };
          delete manifest.dependencies.xlsx;
          fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
        }
        return { ok: true, stdout: '' };
      },
    });
    const installed = await service.install('xlsx', '^0.18.5');
    expect(installed.ok).toBe(true);
    expect(service.list().some((row) => row.name === 'xlsx')).toBe(true);

    await service.pruneUnreferencedLibraries(['xlsx']);
    expect(calls.some((args) => args[0] === 'uninstall' && args.at(-1) === 'xlsx')).toBe(true);
    expect(service.list().some((row) => row.name === 'xlsx')).toBe(false);
  });
});

describe('resolveNpmInvocation', () => {
  const winNode = 'C:\\Program Files\\nodejs\\node.exe';
  const winCli = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js';

  it('runs the npm CLI script that ships next to node, so no shell rewrites the version range', () => {
    const invocation = resolveNpmInvocation(['install', 'lodash@^4.17.0 <5'], {
      platform: 'win32', execPath: winNode, npmExecPath: '', exists: (file) => file === winCli,
    });
    expect(invocation).toEqual({ file: winNode, args: [winCli, 'install', 'lodash@^4.17.0 <5'] });
  });

  it('prefers npm_execpath when it is the npm CLI script', () => {
    const invocation = resolveNpmInvocation(['ls'], {
      platform: 'linux', execPath: '/usr/bin/node', npmExecPath: '/opt/npm/bin/npm-cli.js', exists: () => true,
    });
    expect(invocation).toEqual({ file: '/usr/bin/node', args: ['/opt/npm/bin/npm-cli.js', 'ls'] });
  });

  it('ignores an npm_execpath that is not npm (yarn, pnpm, npx)', () => {
    const invocation = resolveNpmInvocation(['ls'], {
      platform: 'linux', execPath: '/usr/bin/node', npmExecPath: '/opt/yarn/bin/yarn.js', exists: (file) => file.endsWith('yarn.js'),
    });
    expect(invocation).toEqual({ file: 'npm', args: ['ls'] });
  });

  it('falls back to the npm.cmd shim on Windows when no CLI script exists (the caller refuses it)', () => {
    const invocation = resolveNpmInvocation(['ls'], { platform: 'win32', execPath: winNode, npmExecPath: '', exists: () => false });
    expect(invocation.file).toBe('npm.cmd');
  });

  it('finds the real npm on this machine', () => {
    const invocation = resolveNpmInvocation(['--version']);
    expect(invocation.file === process.execPath || invocation.file === 'npm').toBe(true);
  });
});
