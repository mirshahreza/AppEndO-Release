import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';

import { listTrackedPrivateKeyFiles } from '../listTrackedPrivateKeyFiles';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function initRepo(dir: string): void {
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'guard@example.invalid'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Guard Test'], { cwd: dir });
  execFileSync('git', ['add', '-A'], { cwd: dir });
  execFileSync('git', ['commit', '-q', '-m', 'test'], { cwd: dir });
}

describe('no tracked private key files', () => {
  it('finds no private key files in this repository', () => {
    expect(listTrackedPrivateKeyFiles(REPO_ROOT)).toEqual([]);
  });

  it('flags a tracked PEM that contains a private key, and allows a public key', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'no-tracked-private-keys-'));
    try {
      const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
      const privatePem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
      const publicPem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
      fs.writeFileSync(path.join(dir, 'hidden-secret.pem'), privatePem);
      fs.writeFileSync(path.join(dir, 'ok-public.pem'), publicPem);
      fs.writeFileSync(path.join(dir, 'id_rsa'), 'not-a-pem-but-the-name-is-enough');
      fs.writeFileSync(
        path.join(dir, 'note.ts'),
        "export const header = '-----BEGIN OPENSSH PRIVATE KEY-----';\n", // appendo-secret-scan: allow
      );
      initRepo(dir);
      expect(listTrackedPrivateKeyFiles(dir)).toEqual(['hidden-secret.pem', 'id_rsa']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
