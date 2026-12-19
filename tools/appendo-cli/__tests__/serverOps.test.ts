import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { productFileSchema } from '../src/products';
import { serverEnvFile, serverTarget } from '../src/serverOps';

const product = (server: Record<string, unknown>) =>
  productFileSchema.parse({
    id: 'demo',
    version: '0.0.1',
    packages: ['demo'],
    target: { type: 'git-push', repo: 'owner/AppEndO-Demo-Built', secretPrefix: 'DEMO_DEPLOY', fallback: { type: 'ssh', host: 'demo' } },
    server: { deployRoot: '/opt/demo', appUser: 'demo', slotPorts: { a: 3000, b: 3001 }, nginxSiteName: 'demo', ...server },
  });

describe('serverEnvFile (issue #200)', () => {
  it('keeps the default nginx switch when the product does not name one', () => {
    const env = serverEnvFile(product({}));
    expect(env).not.toContain('NGINX_UPSTREAM');
    expect(env).not.toContain('LIVE_LINK');
    expect(env).not.toContain('LEGACY_UNITS');
  });

  it('passes an existing server layout (switch file, live link, older units) to the server script', () => {
    const env = serverEnvFile(product({
      gitRemote: 'git@github-demo:owner/AppEndO-Demo-Built.git',
      nginxUpstream: { file: '/opt/demo/nginx-upstream.conf', format: 'server' },
      liveLink: '/opt/demo/app',
      legacyUnits: ['demo.service'],
    }));
    expect(env).toContain("NGINX_UPSTREAM='/opt/demo/nginx-upstream.conf'");
    expect(env).toContain("NGINX_UPSTREAM_FORMAT='server'");
    expect(env).toContain("LIVE_LINK='/opt/demo/app'");
    expect(env).toContain("LEGACY_UNITS='demo.service'");
    expect(env).toContain("GIT_REMOTE='git@github-demo:owner/AppEndO-Demo-Built.git'");
  });

  it('reaches the server through the ssh alias of the git target fallback', () => {
    expect(serverTarget(product({})).host).toBe('demo');
  });
});

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'appendo-server.sh');

describe.skipIf(process.platform === 'win32')('appendo-server.sh adopts a server set up before #200', () => {
  it('records the slot the live link points at, once', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-adopt-'));
    try {
      fs.mkdirSync(path.join(root, 'slots', 'b'), { recursive: true });
      fs.symlinkSync(path.join(root, 'slots', 'b'), path.join(root, 'app'));
      fs.writeFileSync(path.join(root, 'appendo-server.env'), `PRODUCT='demo'\nSERVICE_MANAGER='process'\nPROXY='file'\nLIVE_LINK='${path.join(root, 'app')}'\n`);
      const run = (...args: string[]) => spawnSync('bash', [SCRIPT, ...args], { env: { ...process.env, APPENDO_DEPLOY_ROOT: root }, encoding: 'utf8' });
      expect(run('setup-check').stdout).toContain('record live slot b');
      const applied = run('setup', '--apply');
      expect(applied.status).toBe(0);
      expect(applied.stdout).toContain('adopted: slot b is live');
      expect(fs.readFileSync(path.join(root, '.appendo', 'active-slot'), 'utf8').trim()).toBe('b');
      expect(run('setup-check').stdout.trim()).toBe('');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
