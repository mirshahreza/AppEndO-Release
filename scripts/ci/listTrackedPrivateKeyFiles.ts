import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PRIVATE_PEM_BLOCK =
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----\s+[A-Za-z0-9+/=\s]+?-----END (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/;

const OPENSSH_V1 = Buffer.from('openssh-key-v1\0');

const PRIVATE_BASENAME =
  /^(?:id_rsa|id_dsa|id_ecdsa|id_ed25519|id_ecdsa_sk|id_ed25519_sk)$/i;

const KEYSTORE = /\.(p12|pfx)$/i;

const MAX_SCAN_BYTES = 256 * 1024;

function posixName(rel: string): string {
  return rel.replace(/\\/g, '/');
}

function isPrivateKeyFilename(rel: string): boolean {
  const base = path.posix.basename(posixName(rel));
  if (base.endsWith('.pub')) return false;
  return PRIVATE_BASENAME.test(base) || KEYSTORE.test(base);
}

function looksBinary(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  return sample.includes(0);
}

function contentLooksLikePrivateKey(buf: Buffer): boolean {
  if (buf.includes(OPENSSH_V1)) return true;
  if (looksBinary(buf)) return false;
  return PRIVATE_PEM_BLOCK.test(buf.toString('utf8'));
}

export function listGitTrackedFiles(repoRoot: string): string[] {
  const out = execFileSync('git', ['ls-files', '-z'], {
    cwd: repoRoot,
    encoding: 'buffer',
  });
  return out
    .toString('utf8')
    .split('\0')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function listTrackedPrivateKeyFiles(repoRoot: string): string[] {
  const found: string[] = [];
  for (const rel of listGitTrackedFiles(repoRoot)) {
    if (isPrivateKeyFilename(rel)) {
      found.push(posixName(rel));
      continue;
    }
    const abs = path.join(repoRoot, rel);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(abs);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_SCAN_BYTES) continue;
    let buf: Buffer;
    try {
      buf = fs.readFileSync(abs);
    } catch {
      continue;
    }
    if (contentLooksLikePrivateKey(buf)) found.push(posixName(rel));
  }
  return [...new Set(found)].sort();
}
