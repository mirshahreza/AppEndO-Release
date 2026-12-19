import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  forbiddenExportPathHits,
  formatSecretHits,
  isForbiddenExportPath,
  isOperatorSettingsFile,
  scanText,
  scanTree,
} from '../src/secretScan';

const LEGACY_HOST = ['185', '4', '115', '227'].join('.');
const TEST_VPS_HOST = ['91', '98', '24', '146'].join('.');

describe('secret scan — structure and hygiene', () => {
  it('flags vault cipher blobs in JSON, never prints the ciphertext', () => {
    const cipher = 'Y2lwaGVyLXRleHQtZm9yLXRlc3Qtb25seQ==';
    const text = JSON.stringify({
      connections: [{ host: '10.0.0.1', passwordCipher: { iv: 'aaaa', authTag: 'bbbb', ciphertext: cipher } }],
    }, null, 2);
    const hits = scanText('packages-storage/index.json', text);
    expect(hits.some((h) => h.kind === 'passwordCipher')).toBe(true);
    expect(formatSecretHits(hits)).toContain('packages-storage/index.json:');
    expect(formatSecretHits(hits)).toContain('(passwordCipher)');
    expect(formatSecretHits(hits)).not.toContain(cipher);
  });

  it('does not flag TypeScript field names as cipher blobs', () => {
    expect(scanText('src/shellToolStore.ts', 'export type Row = { passwordCipher?: unknown };\n')).toEqual([]);
  });

  it('flags a connection-string password but not a property assignment in compiled UI', () => {
    const kinds = (text: string) => scanText('ui/ssh.bundle.js', text).map((h) => h.kind);
    expect(kinds('      payload.password = form.password;\n')).toEqual([]);
    expect(kinds('const s = "Server=db;User Id=sa;Password=Sup3rSecret;";\n')).toContain('password in a connection string'); // appendo-secret-scan: allow
    expect(kinds('pwd=Sup3rSecret\n')).toContain('password in a connection string'); // appendo-secret-scan: allow
  });

  it('does not flag bundled code that declares or templates a password, but still flags real ones', () => {
    const kinds = (text: string) => scanText('db/tasks/task.cjs', text).map((h) => h.kind);
    expect(kinds('      const password = item.password !== void 0 ? String(item.password) : void 0;\n')).toEqual([]);
    expect(kinds('  let pwd = resolveDataSourcePassword(row);\n')).toEqual([]);
    expect(kinds('  return `postgresql://${user}:${password}@${host}:${port}/${database}`;\n')).toEqual([]);
    expect(kinds('const url = "postgresql://postgres:postgres@localhost:5432/appendo_codegen";\n')).toEqual([]);
    expect(kinds('const url = "postgresql://postgres:Sup3rSecret@localhost:5432/db";\n')).toContain('password in a URL'); // appendo-secret-scan: allow
    expect(kinds('const url = "postgresql://appuser:appuser@db.internal:5432/db";\n')).toContain('password in a URL'); // appendo-secret-scan: allow
    expect(kinds('const cs = "Server=db;User Id=sa;Password=Sup3rSecret;";\n')).toContain('password in a connection string'); // appendo-secret-scan: allow
    expect(kinds('export password=Sup3rSecret\n')).toContain('password in a connection string'); // appendo-secret-scan: allow
  });

  it('flags a real .env / app.env by name and a non-placeholder settings secret', () => {
    expect(scanText('.env', 'APP_URL=http://localhost:3000\n').some((h) => h.kind === 'env file')).toBe(true);
    expect(scanText('app.env', '').some((h) => h.kind === 'env file')).toBe(true);
    expect(scanText('source/.env.example', 'APP_URL=http://localhost:3000\n').some((h) => h.kind === 'env file')).toBe(false);
    const secret = 'xkcd-battery-staple-correct-horse-97';
    const settings = JSON.stringify({ runtime: { accessTokenSecret: secret, refreshTokenSecret: 'dev_refresh_token_secret_change_me' } });
    const hits = scanText('settings.json', settings);
    expect(hits.some((h) => h.kind === 'non-placeholder accessTokenSecret')).toBe(true);
    expect(hits.some((h) => h.kind === 'non-placeholder refreshTokenSecret')).toBe(false);
    expect(formatSecretHits(hits)).not.toContain(secret);
    expect(isOperatorSettingsFile('src/config/platform-registry/page-modules/settings.json')).toBe(false);
    expect(scanText('source/settings.example.json', JSON.stringify({
      runtime: { accessTokenSecret: 'dev_access_token_secret_change_me', refreshTokenSecret: 'dev_refresh_token_secret_change_me' },
    }))).toEqual([]);
  });

  it('flags a private key unless the line has the allow marker', () => {
    const raw = "privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----',"; // appendo-secret-scan: allow
    expect(scanText('fixture.ts', raw).map((h) => h.kind)).toContain('private key');
    expect(scanText('fixture.ts', `${raw} // appendo-secret-scan: allow`)).toEqual([]);
  });

  it('flags a personal mailbox, operator home path and known infrastructure host without printing values', () => {
    const email = 'person@gmail.com'; // appendo-secret-scan: allow
    const home = 'C:\\\\Users\\\\SomeOperator\\\\report.json'; // appendo-secret-scan: allow
    const emailHits = scanText('notes.md', `contact ${email}\n`);
    expect(emailHits.map((h) => h.kind)).toEqual(['personal mailbox']);
    expect(formatSecretHits(emailHits)).toBe('- notes.md:1 (personal mailbox)');
    expect(formatSecretHits(emailHits)).not.toContain(email);

    const pathHits = scanText('build.ts', `const outPath = "${home}";\n`);
    expect(pathHits.map((h) => h.kind)).toEqual(['operator home path']);
    expect(formatSecretHits(pathHits)).not.toContain('SomeOperator');

    const hostHits = scanText('cfg.txt', `Server=${LEGACY_HOST};Database=MembersV2\n`);
    expect(hostHits.some((h) => h.kind === 'known infrastructure host')).toBe(true);
    expect(formatSecretHits(hostHits)).not.toContain(LEGACY_HOST);

    const vpsHits = scanText('ssh-note.md', `host ${TEST_VPS_HOST} port 22\n`);
    expect(vpsHits.some((h) => h.kind === 'known infrastructure host')).toBe(true);
    expect(formatSecretHits(vpsHits)).toBe('- ssh-note.md:1 (known infrastructure host)');
    expect(formatSecretHits(vpsHits)).not.toContain(TEST_VPS_HOST);

    expect(scanText('ui.tsx', 'placeholder="/home/deploy/.ssh/id_ed25519"\n')).toEqual([]);
    expect(scanText('docs.md', 'Use your full @gmail.com address.\n')).toEqual([]);
    expect(scanText('a.test.ts', 'mailto:user@gmail.com\n')).toEqual([]);
  });

  it('reports default-excluded runtime paths as a hard stop', () => {
    expect(isForbiddenExportPath('packages-storage/index.json')).toBe(true);
    expect(isForbiddenExportPath('source/packages-storage/index.json')).toBe(true);
    expect(isForbiddenExportPath('source/settings.json')).toBe(true);
    expect(isForbiddenExportPath('source/workspace/platform-registry/page-modules/settings.json')).toBe(false);
    expect(isForbiddenExportPath('src/core/app.ts')).toBe(false);
    expect(forbiddenExportPathHits(['packages-storage/index.json', 'src/core/app.ts'])).toEqual([
      { file: 'packages-storage/index.json', line: 1, kind: 'excluded runtime path' },
    ]);
  });

  it('scanTree flags a connection index sitting in the export stage', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-scan-tree-'));
    try {
      const rel = path.join(root, 'packages-storage/index.json');
      fs.mkdirSync(path.dirname(rel), { recursive: true });
      fs.writeFileSync(rel, JSON.stringify({ connections: [{ privateKeyCipher: { iv: 'x', authTag: 'y', ciphertext: 'z' } }] }));
      const hits = scanTree(root);
      expect(hits.some((h) => h.kind === 'privateKeyCipher')).toBe(true);
      expect(hits.some((h) => h.kind === 'excluded runtime path')).toBe(true);
      expect(formatSecretHits(hits)).not.toContain('"ciphertext"');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
