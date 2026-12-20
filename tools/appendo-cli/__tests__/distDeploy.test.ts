import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PERSISTENT_NAMES,
  deployDistRelease,
  deployFromDistOrSsh,
  recordRuntimeFailure,
} from '../src/distDeploy';

const roots: string[] = [];

function makeRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-deploy-'));
  roots.push(root);
  return root;
}

function writeRelease(dir: string, version: string): void {
  const release = path.join(dir, 'releases', version);
  fs.mkdirSync(path.join(release, 'app'), { recursive: true });
  fs.writeFileSync(path.join(release, 'app', 'package.json'), `{"version":"${version}"}\n`);
  fs.writeFileSync(path.join(release, 'health.ok'), 'ok\n');
  fs.mkdirSync(path.join(release, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(release, 'uploads', 'nope.txt'), 'must-not-replace\n');
}

function seedServer(server: string, version: string): void {
  fs.mkdirSync(path.join(server, 'versions', version, 'app'), { recursive: true });
  fs.mkdirSync(path.join(server, 'persistent'), { recursive: true });
  fs.mkdirSync(path.join(server, 'packages-storage'), { recursive: true });
  fs.mkdirSync(path.join(server, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(server, 'versions', version, 'app', 'package.json'), `{"version":"${version}"}\n`);
  fs.writeFileSync(path.join(server, 'current'), `${version}\n`);
  fs.writeFileSync(path.join(server, 'persistent', 'settings.json'), '{"keep":true}\n');
  fs.writeFileSync(path.join(server, 'packages-storage', 'installed.txt'), 'keep\n');
  fs.writeFileSync(path.join(server, 'uploads', 'photo.bin'), 'keep\n');
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('dist deployment', () => {
  it('replaces the whole product from built files, then deletes the previous version', () => {
    const root = makeRoot();
    const dist = path.join(root, 'dist');
    const server = path.join(root, 'server');
    writeRelease(dist, '0.0.51');
    seedServer(server, '0.0.50');
    let sawBoth = false;
    let sawUpdating = false;
    const result = deployDistRelease({
      distRoot: dist,
      serverRoot: server,
      version: '0.0.51',
      start: (versionDir) => {
        sawBoth = fs.existsSync(path.join(server, 'versions', '0.0.50'))
          && fs.existsSync(versionDir);
        sawUpdating = fs.existsSync(path.join(server, 'updating.html'));
      },
    });
    expect(result.result).toBe('success');
    expect(sawBoth).toBe(true);
    expect(sawUpdating).toBe(true);
    expect(fs.existsSync(path.join(server, 'updating.html'))).toBe(false);
    expect(fs.readFileSync(path.join(server, 'current'), 'utf8').trim()).toBe('0.0.51');
    expect(fs.existsSync(path.join(server, 'versions', '0.0.50'))).toBe(false);
    expect(fs.readFileSync(path.join(server, 'persistent', 'settings.json'), 'utf8')).toContain('keep');
    expect(fs.readFileSync(path.join(server, 'packages-storage', 'installed.txt'), 'utf8')).toBe('keep\n');
    expect(fs.readFileSync(path.join(server, 'uploads', 'photo.bin'), 'utf8')).toBe('keep\n');
    expect(fs.readFileSync(path.join(dist, 'deployment-log.jsonl'), 'utf8')).toContain('"result":"success"');
    expect(fs.readFileSync(path.join(server, 'deployment-log.jsonl'), 'utf8')).toContain('"result":"success"');
    expect(PERSISTENT_NAMES).toContain('packages-storage');
  });

  it('reactivates the previous version when the health check fails and removes the updating page', () => {
    const root = makeRoot();
    const dist = path.join(root, 'dist');
    const server = path.join(root, 'server');
    writeRelease(dist, '0.0.51');
    seedServer(server, '0.0.50');
    const result = deployDistRelease({
      distRoot: dist,
      serverRoot: server,
      version: '0.0.51',
      health: () => { throw new Error('health failed'); },
    });
    expect(result.result).toBe('reactivated');
    expect(fs.readFileSync(path.join(server, 'current'), 'utf8').trim()).toBe('0.0.50');
    expect(fs.existsSync(path.join(server, 'updating.html'))).toBe(false);
    expect(fs.existsSync(path.join(server, 'versions', '0.0.50'))).toBe(true);
  });

  it('keeps the updating page and does not reactivate when a migration is incompatible', () => {
    const root = makeRoot();
    const dist = path.join(root, 'dist');
    const server = path.join(root, 'server');
    writeRelease(dist, '0.0.51');
    seedServer(server, '0.0.50');
    const result = deployDistRelease({
      distRoot: dist,
      serverRoot: server,
      version: '0.0.51',
      migrations: [{ id: 'hawiety/0002.sql', packageId: 'hawiety', sql: '-- incompatible\nDROP TABLE members;\n' }],
    });
    expect(result.result).toBe('incompatible-stopped');
    expect(fs.existsSync(path.join(server, 'updating.html'))).toBe(true);
    expect(fs.readFileSync(path.join(server, 'current'), 'utf8').trim()).toBe('0.0.50');
    expect(fs.readFileSync(path.join(server, 'deployment-log.jsonl'), 'utf8')).toContain('incompatible');
  });

  it('applies an additive migration and reactivates when a later additive migration fails', () => {
    const root = makeRoot();
    const dist = path.join(root, 'dist');
    const server = path.join(root, 'server');
    writeRelease(dist, '0.0.51');
    seedServer(server, '0.0.50');
    const result = deployDistRelease({
      distRoot: dist,
      serverRoot: server,
      version: '0.0.51',
      migrations: [
        { id: 'platform/0001.sql', packageId: 'platform', sql: 'ALTER TABLE app ADD COLUMN note text;\n' },
        { id: 'hawiety/0002.sql', packageId: 'hawiety', sql: 'ALTER TABLE members ADD COLUMN note text;\n' },
      ],
      failMigration: (migration) => {
        if (migration.id === 'hawiety/0002.sql') throw new Error('disk full');
      },
    });
    expect(result.result).toBe('reactivated');
    expect(fs.existsSync(path.join(server, 'updating.html'))).toBe(false);
    const applied = JSON.parse(fs.readFileSync(path.join(server, 'persistent', 'migrations.json'), 'utf8')) as { id: string }[];
    expect(applied.map((row) => row.id)).toEqual(['platform/0001.sql']);
  });

  it('does not redeploy the previous version when the live version fails later', () => {
    const root = makeRoot();
    const dist = path.join(root, 'dist');
    const server = path.join(root, 'server');
    writeRelease(dist, '0.0.51');
    seedServer(server, '0.0.50');
    deployDistRelease({ distRoot: dist, serverRoot: server, version: '0.0.51' });
    recordRuntimeFailure(dist, server, 'crash while users are working');
    expect(fs.readFileSync(path.join(server, 'current'), 'utf8').trim()).toBe('0.0.51');
    expect(fs.readFileSync(path.join(server, 'deployment-log.jsonl'), 'utf8')).toContain('"reactivated":false');
  });

  it('installs Hawiety, CMS, Remote Hubs, and Voting on a fresh server', () => {
    const root = makeRoot();
    const dist = path.join(root, 'dist');
    const server = path.join(root, 'server');
    writeRelease(dist, '0.0.50');
    fs.writeFileSync(path.join(dist, 'releases', '0.0.50', 'default-packages.json'), `${JSON.stringify({
      product: 'hawiety',
      packages: [
        { id: 'hawiety', version: '0.3.34' },
        { id: 'cms', version: '0.1.0' },
        { id: 'remote-hubs', version: '1.0.6' },
        { id: 'voting', version: '0.1.0' },
      ],
    })}\n`);
    const result = deployDistRelease({ distRoot: dist, serverRoot: server, version: '0.0.50' });
    expect(result.result).toBe('success');
    for (const id of ['hawiety', 'cms', 'remote-hubs', 'voting']) {
      const state = JSON.parse(fs.readFileSync(
        path.join(server, 'packages-storage', 'installed', `${id}.install-state.json`),
        'utf8',
      )) as { status: string; enabled: boolean; packageId: string };
      expect(state).toMatchObject({ packageId: id, status: 'installed', enabled: true });
    }
  });

  it('does not replace packages that are already installed', () => {
    const root = makeRoot();
    const dist = path.join(root, 'dist');
    const server = path.join(root, 'server');
    writeRelease(dist, '0.0.51');
    fs.writeFileSync(path.join(dist, 'releases', '0.0.51', 'default-packages.json'), '{"packages":[{"id":"voting","version":"0.1.0"}]}\n');
    seedServer(server, '0.0.50');
    fs.mkdirSync(path.join(server, 'packages-storage', 'installed'), { recursive: true });
    fs.writeFileSync(
      path.join(server, 'packages-storage', 'installed', 'hawiety.install-state.json'),
      '{"packageId":"hawiety","status":"installed"}\n',
    );
    deployDistRelease({ distRoot: dist, serverRoot: server, version: '0.0.51' });
    expect(fs.existsSync(path.join(server, 'packages-storage', 'installed', 'voting.install-state.json'))).toBe(false);
    expect(fs.readFileSync(path.join(server, 'packages-storage', 'installed.txt'), 'utf8')).toBe('keep\n');
  });

  it('uses SSH when the Dist directory is missing and still does not rebuild', () => {
    const root = makeRoot();
    const ssh = path.join(root, 'ssh-built', '0.0.51');
    fs.mkdirSync(path.join(ssh, 'app'), { recursive: true });
    fs.writeFileSync(path.join(ssh, 'app', 'package.json'), '{"version":"0.0.51"}\n');
    fs.writeFileSync(path.join(ssh, 'health.ok'), 'ok\n');
    const server = path.join(root, 'server');
    const result = deployFromDistOrSsh({
      distRoot: path.join(root, 'missing-dist'),
      serverRoot: server,
      version: '0.0.51',
      sshSource: ssh,
    });
    expect(result).toMatchObject({ result: 'success', via: 'ssh' });
    expect(fs.readFileSync(path.join(server, 'current'), 'utf8').trim()).toBe('0.0.51');
  });
});
