import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { publishPlatformCommand } from '../src/commands/publishPlatform';
import {
  decideReleaseUpload,
  githubFetch,
  nextPatchVersion,
  platformTarballUrl,
  rewritePackageManifest,
  stagePlatformPackage,
  uploadPlatformRelease,
} from '../src/publishPlatform';

describe('publish platform', () => {
  it('takes the next patch after the highest vX.Y.Z tag', () => {
    expect(nextPatchVersion(['v0.0.9', 'v0.0.24', 'v0.0.18', 'not-a-tag'])).toBe('0.0.25');
    expect(nextPatchVersion(['v1.4.2'])).toBe('1.4.3');
    expect(nextPatchVersion([])).toBe('0.0.1');
  });

  it('rewrites a package to the platform tarball and build scripts', () => {
    const pkg = rewritePackageManifest({
      name: '@appendo/pkg-survey',
      dependencies: { '@appendo/sdk': '0.1.0', '@appendo/ui': '0.1.0', '@appendo/cli': '0.1.0' },
    }, '0.0.25');
    expect(pkg.dependencies).toEqual({});
    expect(pkg.devDependencies).toEqual({
      '@appendo/platform': platformTarballUrl('0.0.25'),
    });
    expect((pkg.scripts as { build: string }).build).toBe('appendo-platform build --package .');
    expect(String((pkg.devDependencies as { '@appendo/platform': string })['@appendo/platform'])).not.toContain('package-staging');
  });

  it('skips an identical release asset and refuses a different one', () => {
    expect(decideReleaseUpload(null, 'appendo-platform-0.0.25.tgz', 'abc')).toBe('create');
    expect(decideReleaseUpload({
      body: 'sha256:abc',
      assets: [{ name: 'appendo-platform-0.0.25.tgz' }],
    }, 'appendo-platform-0.0.25.tgz', 'abc')).toBe('skip');
    expect(decideReleaseUpload({
      body: 'sha256:other',
      assets: [{ name: 'appendo-platform-0.0.25.tgz' }],
    }, 'appendo-platform-0.0.25.tgz', 'abc')).toBe('conflict');
  });

  it('retries a dropped GitHub socket and then uploads', async () => {
    let failures = 0;
    const alwaysDrop = (async () => {
      failures += 1;
      const error = new TypeError('fetch failed');
      (error as TypeError & { cause?: { code: string } }).cause = { code: 'UND_ERR_SOCKET' };
      throw error;
    }) as typeof fetch;
    await expect(githubFetch(alwaysDrop, 'lookup', 'https://example.test')).rejects.toThrow(/lookup failed after 3 attempts/);
    expect(failures).toBe(3);

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-upload-'));
    const tarball = path.join(root, 'appendo-platform-0.0.25.tgz');
    fs.writeFileSync(tarball, 'tarball-bytes');
    let dropped = false;
    let createdBody = '';
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      if (!dropped) {
        dropped = true;
        throw new TypeError('fetch failed');
      }
      if (String(url).includes('/releases/tags/')) return new Response('', { status: 404 });
      if (init?.method === 'POST' && String(url).endsWith('/releases')) {
        createdBody = String(init.body ?? '');
        return new Response(JSON.stringify({ upload_url: 'https://uploads.example/assets{?name,label}' }), { status: 201 });
      }
      const headers = init?.headers as Record<string, string>;
      expect(headers.connection).toBe('close');
      expect(headers['content-length']).toBe(String(Buffer.byteLength('tarball-bytes')));
      return new Response('', { status: 201 });
    }) as typeof fetch;
    await expect(uploadPlatformRelease({
      repo: 'mirshahreza/AppEndO-Release',
      version: '0.0.25',
      tarball,
      commitSha: 'abc',
      token: 'token',
      fetchImpl,
    })).resolves.toBe('created');
    const created = JSON.parse(createdBody) as { target_commitish: string; body: string };
    expect(created.target_commitish).toBe('main');
    expect(created.body).toContain('source:abc');
    expect(created.body).toContain('sha256:');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('includes the GitHub response when release creation is rejected', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-upload-422-'));
    const tarball = path.join(root, 'appendo-platform-0.0.25.tgz');
    fs.writeFileSync(tarball, 'tarball-bytes');
    const fetchImpl = (async (url: string) => {
      if (String(url).includes('/releases/tags/')) return new Response('', { status: 404 });
      return new Response('{"message":"Invalid target_commitish"}', { status: 422 });
    }) as typeof fetch;
    await expect(uploadPlatformRelease({
      repo: 'mirshahreza/AppEndO-Release',
      version: '0.0.25',
      tarball,
      commitSha: 'd534304c',
      token: 'token',
      fetchImpl,
    })).rejects.toThrow(/422.*Invalid target_commitish/);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('dry-run prints the version and does not upload', async () => {
    let uploaded = false;
    const lines: string[] = [];
    const code = await publishPlatformCommand(
      { positional: [], flags: { 'dry-run': true, repo: 'mirshahreza/AppEndO-Release' } },
      {
        tags: ['v0.0.24'],
        log: (line) => lines.push(line),
        upload: async () => {
          uploaded = true;
          return 'created';
        },
      },
    );
    expect(code).toBe(0);
    expect(uploaded).toBe(false);
    expect(lines.join('\n')).toContain('v0.0.25');
    expect(lines.join('\n')).toContain('Not built and not uploaded');
  });

  it('fails the leak check when package content is packed', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-pack-'));
    const source = path.join(root, 'source');
    fs.mkdirSync(path.join(source, 'sdk/sdk/src'), { recursive: true });
    fs.writeFileSync(path.join(source, 'sdk/sdk/src/index.ts'), 'export const ok = 1;\n');
    fs.mkdirSync(path.join(source, 'sdk/ui/src'), { recursive: true });
    fs.writeFileSync(path.join(source, 'sdk/ui/src/index.ts'), 'export const ui = 1;\n');
    fs.mkdirSync(path.join(source, 'sdk/cli/src'), { recursive: true });
    fs.writeFileSync(path.join(source, 'sdk/cli/src/main.ts'), 'export {}\n');
    fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ dependencies: {
      esbuild: '^0.28.2',
      'typescript-api': 'npm:typescript@~6.0.3',
      'local-shim': 'file:./tools/local-shim',
    } }));
    fs.mkdirSync(path.join(source, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(source, 'dist/server.cjs'), 'start\n');
    fs.mkdirSync(path.join(source, 'dist/notes'), { recursive: true });
    fs.writeFileSync(path.join(source, 'dist/notes/leak.txt'), 'see package-staging/AppEndO-Pkg-Shop\n');
    expect(() => stagePlatformPackage(source, path.join(root, 'stage'), '0.0.25')).toThrow(/leak check failed/);
    fs.rmSync(path.join(source, 'dist/notes'), { recursive: true, force: true });
    const stage = path.join(root, 'stage-ok');
    stagePlatformPackage(source, stage, '0.0.25');
    expect(fs.existsSync(path.join(stage, 'bin/appendo-platform.mjs'))).toBe(true);
    // The server requires an aliased package by its alias; without it the published platform does not start.
    expect((JSON.parse(fs.readFileSync(path.join(stage, 'package.json'), 'utf8')) as { dependencies: unknown }).dependencies)
      .toEqual({ esbuild: '^0.28.2', 'typescript-api': 'npm:typescript@~6.0.3' });
    expect(fs.existsSync(path.join(stage, 'host/appendo-host.d.ts'))).toBe(true);
    expect(fs.existsSync(path.join(stage, 'src'))).toBe(false);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
