import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateCatalogKey } from '../../../src/core/packages/packageCatalogSignature';
import { treeHash } from '../src/artifact';
import { releaseKeyCommand } from '../src/commands/catalog';
import { productFileSchema } from '../src/products';
import { RELEASE_SIGNATURE_FILE, signRelease } from '../src/releaseSignature';
import { serverEnvFile } from '../src/serverOps';
import { parseArgs, writeJsonFile } from '../src/util';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'appendo-server.sh');
/** The check as the server runs it, taken out of the shell script so it also runs where there is no bash. */
const CHECK = /<<'NODE'[^\n]*\n([\s\S]*?)\nNODE\n/.exec(fs.readFileSync(SCRIPT, 'utf8').replace(/\r\n/g, '\n'))![1]!;

describe('release signature (#327 D5)', () => {
  let base: string;
  let stage: string;
  let hash: string;
  const key = generateCatalogKey();
  const other = generateCatalogKey();

  /** A release folder made in the order buildArtifact makes it. */
  const makeRelease = (keys: string[]) => {
    fs.mkdirSync(path.join(stage, 'app', 'dist'), { recursive: true });
    fs.writeFileSync(path.join(stage, 'app', 'dist', 'server.cjs'), 'console.log(1)\r\n');
    fs.writeFileSync(path.join(stage, 'app', 'package.json'), '{}\n');
    const info = { product: 'demo', version: '1.0.0', commit: 'abc' };
    writeJsonFile(path.join(stage, 'appendo-artifact.json'), { ...info, hash: '', builtAt: '' });
    hash = treeHash(stage);
    writeJsonFile(path.join(stage, 'appendo-artifact.json'), { ...info, hash, builtAt: '2026-12-25T00:00:00.000Z' });
    fs.copyFileSync(path.join(stage, 'appendo-artifact.json'), path.join(stage, 'app', 'appendo-artifact.json'));
    const files = keys.map((pem, index) => {
      const file = path.join(base, `key-${index}.pem`);
      fs.writeFileSync(file, pem);
      return file;
    });
    return signRelease(stage, hash, { APPENDO_HOME: path.join(base, 'home'), APPENDO_RELEASE_KEY: files.join(path.delimiter) });
  };
  const check = (trusted = key.publicKey, wanted = hash.slice(0, 12)) =>
    spawnSync(process.execPath, ['-', stage, trusted, wanted], { input: CHECK, encoding: 'utf8' });

  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-sig-'));
    stage = path.join(base, 'release');
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

  it('accepts the release that was built, also next to the Built repo workflows', () => {
    expect(makeRelease([key.privateKeyPem])).toBe(true);
    fs.mkdirSync(path.join(stage, '.github', 'workflows'), { recursive: true });
    fs.writeFileSync(path.join(stage, '.github', 'workflows', 'appendo-app.yml'), 'on: push\n');
    const result = check();
    expect(result.stderr).toContain('ok (1.0.0)');
    expect(result.status).toBe(0);
  });

  it('accepts the old and the new key during a key change', () => {
    makeRelease([other.privateKeyPem, key.privateKeyPem]);
    expect(check(key.publicKey).status).toBe(0);
    expect(check(`${other.publicKey} ${generateCatalogKey().publicKey}`).status).toBe(0);
  });

  it.each([
    ['a changed file', () => fs.appendFileSync(path.join(stage, 'app', 'dist', 'server.cjs'), '//'), 'not the ones that were built'],
    ['an added file', () => fs.writeFileSync(path.join(stage, 'app', 'extra.js'), ''), 'not the ones that were built'],
    ['an added node_modules', () => {
      fs.mkdirSync(path.join(stage, 'app', 'node_modules'));
      fs.writeFileSync(path.join(stage, 'app', 'node_modules', 'x.js'), '');
    }, 'not the ones that were built'],
    ['a changed version', () => {
      const file = path.join(stage, 'appendo-artifact.json');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('1.0.0', '9.0.0'));
    }, 'not the ones that were built'],
    ['a changed copy of the release data', () => fs.writeFileSync(path.join(stage, 'app', 'appendo-artifact.json'), '{}'), 'was changed'],
    ['no signature', () => fs.rmSync(path.join(stage, RELEASE_SIGNATURE_FILE)), 'not signed'],
  ])('refuses %s', (_name, change, message) => {
    makeRelease([key.privateKeyPem]);
    expect(check().status).toBe(0);
    change();
    const result = check();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
  });

  it('refuses another key and a release under another name', () => {
    makeRelease([other.privateKeyPem]);
    expect(check().stderr).toContain('not signed with a key this server trusts');
    expect(check(other.publicKey, 'ffffffffffff').stderr).toContain('another release');
  });

  it('does not sign a release with the package catalog key', () => {
    makeRelease([]);
    const file = path.join(base, 'catalog.pem');
    fs.writeFileSync(file, key.privateKeyPem);
    expect(() => signRelease(stage, hash, { APPENDO_RELEASE_KEY: file }, [key])).toThrow('package catalog key');
    expect(fs.existsSync(path.join(stage, RELEASE_SIGNATURE_FILE))).toBe(false);
  });

  it('leaves a release unsigned when the machine has no key', () => {
    expect(makeRelease([])).toBe(false);
    expect(fs.existsSync(path.join(stage, RELEASE_SIGNATURE_FILE))).toBe(false);
  });

  it('makes a key outside git and sends the public one to the server', () => {
    const lines: string[] = [];
    const file = path.join(base, 'home', 'keys', 'release.pem');
    expect(releaseKeyCommand(parseArgs(['new']), { APPENDO_HOME: path.join(base, 'home') }, (line) => lines.push(line))).toBe(0);
    expect(fs.readFileSync(file, 'utf8')).toContain('PRIVATE KEY');
    expect(lines.join('\n')).not.toContain('PRIVATE KEY');
    const publicKey = /"([^"]+)"/.exec(lines.at(-1)!)![1]!;
    const server = { deployRoot: '/opt/demo', appUser: 'demo', slotPorts: { a: 3000, b: 3001 }, nginxSiteName: 'demo' };
    const product = (extra: object) => productFileSchema.parse({
      id: 'demo', version: '0.0.1', packages: ['demo'], target: { type: 'ssh', host: 'demo' }, server: { ...server, ...extra },
    });
    expect(serverEnvFile(product({}))).not.toContain('RELEASE_PUBLIC_KEYS');
    expect(serverEnvFile(product({ releaseKeys: [publicKey] }))).toContain(`RELEASE_PUBLIC_KEYS='${publicKey}'`);
    expect(() => product({ releaseKeys: ["x'; rm -rf /"] })).toThrow();
  });
});

describe.skipIf(process.platform === 'win32')('appendo-server.sh takes only checked releases', () => {
  it('refuses an unsigned archive and a folder it did not check, and takes a signed one', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-sig-sh-'));
    try {
      const key = generateCatalogKey();
      const root = path.join(base, 'server');
      fs.mkdirSync(path.join(root, 'releases'), { recursive: true });
      fs.writeFileSync(path.join(root, 'appendo-server.env'), `PRODUCT='demo'\nSERVICE_MANAGER='process'\nPROXY='file'\nRELEASE_PUBLIC_KEYS='${key.publicKey}'\n`);
      const run = (...args: string[]) => spawnSync('bash', [SCRIPT, ...args], { env: { ...process.env, APPENDO_DEPLOY_ROOT: root }, encoding: 'utf8' });
      const stage = path.join(base, 'stage');
      fs.mkdirSync(path.join(stage, 'app'), { recursive: true });
      fs.writeFileSync(path.join(stage, 'app', 'a.js'), '1');
      writeJsonFile(path.join(stage, 'appendo-artifact.json'), { product: 'demo', version: '1.0.0', hash: '', builtAt: '' });
      const hash = treeHash(stage);
      writeJsonFile(path.join(stage, 'appendo-artifact.json'), { product: 'demo', version: '1.0.0', hash, builtAt: 'now' });
      const archive = path.join(base, `demo-1.0.0-${hash.slice(0, 12)}.tar.gz`);
      const dir = path.join(root, 'releases', hash.slice(0, 12));
      const pack = () => spawnSync('tar', ['-czf', archive, '-C', stage, '.']);

      pack();
      expect(run('unpack', archive).stderr).toContain('release refused');
      expect(fs.existsSync(dir)).toBe(false);
      fs.cpSync(stage, dir, { recursive: true });
      expect(run('app', dir).stderr).toContain('was not checked for a signature');

      fs.writeFileSync(path.join(base, 'key.pem'), key.privateKeyPem);
      signRelease(stage, hash, { APPENDO_RELEASE_KEY: path.join(base, 'key.pem') });
      pack();
      const accepted = run('unpack', archive);
      expect(accepted.stderr).toContain('release signature: ok');
      expect(accepted.stdout.trim()).toBe(dir);
      expect(fs.existsSync(path.join(root, '.appendo', 'verified', hash.slice(0, 12)))).toBe(true);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
