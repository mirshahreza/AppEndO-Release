import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { findBash } from '../../../scripts/ci/run-bash.mjs';

const REPO = path.resolve(__dirname, '../../..');
const SCRIPT = path.join(REPO, 'tools/appendo-cli/server/appendo-server.sh').replace(/\\/g, '/');
const roots: string[] = [];
afterAll(() => { for (const dir of roots) fs.rmSync(dir, { recursive: true, force: true }); });

function fixture(): { root: string; units: string; run: (...args: string[]) => string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-harden-')).replace(/\\/g, '/');
  roots.push(root);
  const units = `${root}/units`;
  fs.mkdirSync(units);
  fs.writeFileSync(`${root}/appendo-server.env`, "PRODUCT='demo'\nSERVICE_MANAGER='systemd'\nPROXY='file'\n");
  const run = (...args: string[]) => {
    const r = spawnSync(findBash(), [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, APPENDO_DEPLOY_ROOT: root, SYSTEMD_DIR: units } });
    if (r.status !== 0) throw new Error(r.stderr);
    return r.stdout;
  };
  return { root, units, run };
}

describe('systemd unit of a slot', () => {
  it('listens on loopback only and runs in a sandbox', () => {
    const { root, run } = fixture();
    const unit = run('print-unit', 'a');
    for (const line of ['Environment=APPENDO_LISTEN_HOST=127.0.0.1', 'NoNewPrivileges=true', 'PrivateTmp=true', 'ProtectSystem=strict', `ReadWritePaths=${root}`, 'UMask=0027']) {
      expect(unit.split('\n')).toContain(line);
    }
    expect(unit).toMatch(/^ProtectHome=(true|read-only)$/m);
    // An owner's own value in secrets.env still wins: systemd applies EnvironmentFile after Environment.
    expect(unit).toContain(`EnvironmentFile=-${root}/persistent/secrets.env`);
  }, 30_000);

  it('reports an older unit as something to harden, not as missing', () => {
    const { units, run } = fixture();
    fs.writeFileSync(`${units}/demo-app-a.service`, '[Service]\nEnvironment=PORT=3000\n');
    expect(run('setup')).toContain('unit demo-app-a.service listens on every network card or has no sandbox');
    // setup-check decides whether a release may start: an old unit must not stop it.
    expect(run('setup-check')).not.toContain('network card');

    fs.mkdirSync(`${units}/demo-app-a.service.d`);
    fs.writeFileSync(`${units}/demo-app-a.service.d/50.conf`, '[Service]\nEnvironment=APPENDO_LISTEN_HOST=127.0.0.1\nNoNewPrivileges=true\n');
    expect(run('setup')).not.toContain('network card');
  }, 60_000);
});

describe('nginx caps', () => {
  const conf = fs.readFileSync(path.join(REPO, 'tools/appendo-cli/server/nginx-api-exposure-http.conf'), 'utf8');
  const patterns = [...conf.matchAll(/^\s+(~\*?)(\S+)\s/gm)].map((m) => new RegExp(m[2], m[1] === '~*' ? 'i' : ''));

  it.each(['/api/auth/login', '/API/auth/login', '/api/auth/login/', '/api/About'])('%s matches a strict or local-only pattern', (uri) => {
    expect(patterns.filter((p) => p.source !== new RegExp('^/api/').source).some((p) => p.test(uri))).toBe(true);
  });
});
