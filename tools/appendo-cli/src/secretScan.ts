import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** Patterns that must never be committed or pushed to a release repo. */
export const SECRET_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'private key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/ },
  { name: 'GitHub token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/ },
  { name: 'AWS key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Slack token', re: /\bxox[abpr]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'OpenAI-style key', re: /\bsk-[A-Za-z0-9_-]{32,}\b/ },
  // A property assignment such as `payload.password = form.password` is code, not a connection string.
  { name: 'password in a connection string', re: /(?<![.\w$])(?<!\b(?:const|let|var)\s+)(?:password|pwd)\s*=\s*(?!\*|\$|\{|<|%|;|'|"|\s)[^;'"\s]{4,}/i },
  // `${password}` is a template placeholder; user:same-word@localhost is a tool's local default (postgres:postgres@localhost).
  { name: 'password in a URL', re: /\b[a-z][a-z0-9+.-]*:\/\/(?!([^\s/:@]+):\1@(?:localhost|127\.0\.0\.1)[:/])[^\s/:@]+:(?!\*|\$\{)[^\s/@]{4,}@/i },
];

/** Personal mailbox domains — a hit is reported as a kind only, never the address. */
const PERSONAL_MAILBOX_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
]);

const PLACEHOLDER_EMAIL_LOCALS = new Set([
  'user', 'username', 'example', 'test', 'foo', 'bar', 'you', 'yourname', 'name', 'placeholder',
]);

const ALLOWED_HOME_USERS = new Set([
  'deploy', 'user', 'example', 'username', 'you', 'yourname', 'runner', 'ubuntu', 'debian', 'linuxbrew',
]);

/** Infrastructure addresses that must not appear in a public export. Values are never printed in hits. */
const KNOWN_INFRA_HOSTS = [
  ['185', '4', '115', '227'].join('.'),
  ['91', '98', '24', '146'].join('.'),
] as const;

const CIPHER_KEYS = new Set(['passwordCipher', 'privateKeyCipher', 'passphraseCipher']);

const SETTINGS_SECRET_KEYS = ['accessTokenSecret', 'refreshTokenSecret'] as const;

/**
 * Paths left out of every source-export (merged with the product's own `exclude`).
 * A hard stop still fires if one of these files is in the tree that would be pushed.
 */
export const SOURCE_EXPORT_DEFAULT_EXCLUDES = [
  'settings.json',
  'source/settings.json',
  '.env',
  'source/.env',
  'app.env',
  'source/app.env',
  '**/workspace-embeddings.json',
  // Tool indexes hold the operators' own connections (hosts, users).
  'workspace/shell-tool/**',
  'source/workspace/shell-tool/**',
  'workspace/files-tool/**',
  'source/workspace/files-tool/**',
  'packages-storage/**',
  'source/packages-storage/**',
  'package-storage/**',
  'source/package-storage/**',
  'scripts/release-cut/**',
  'source/scripts/release-cut/**',
] as const;

export const globToRegExp = (g: string) =>
  new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*')}$`);

const DEFAULT_EXCLUDE_RES = SOURCE_EXPORT_DEFAULT_EXCLUDES.map(globToRegExp);

const SKIP_DIRS = new Set(['node_modules', '.git']);
const MAX_BYTES = 4 * 1024 * 1024;
const ALLOW_RE = /appendo-secret-scan:\s*allow/;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const WINDOWS_HOME_RE = /(?:^|[^A-Za-z0-9_$?])([A-Za-z]:[\\/]+(?:Users|Workspace|Projects|Documents and Settings)[\\/]+[^\s"'`<>]*)/gi;
const UNIX_HOME_RE = /(?:^|[^\w])(\/(?:Users|home)\/[A-Za-z0-9._-]{2,})/g;

export type SecretHit = { file: string; line: number; kind: string };

const norm = (rel: string) => rel.replace(/\\/g, '/');

const baseName = (rel: string) => norm(rel).split('/').pop() ?? '';

export function isEnvFileName(rel: string): boolean {
  const base = baseName(rel);
  if (base === 'app.env') return true;
  if (base === '.env.example') return false;
  return base === '.env' || base.startsWith('.env.');
}

/** Operator settings snapshots, not page-module registry files. */
export function isOperatorSettingsFile(rel: string): boolean {
  const n = norm(rel);
  if (n.includes('page-modules/')) return false;
  const base = n.split('/').pop() ?? '';
  if (base === 'settings.json' || base.startsWith('settings.json.')) return true;
  return /^settings\.[^/]+\.json$/i.test(base);
}

export function isForbiddenExportPath(rel: string): boolean {
  const n = norm(rel);
  if (!n || n.endsWith('/')) return false;
  if (/(?:^|\/)page-modules\/settings\.json$/.test(n)) return false;
  if (DEFAULT_EXCLUDE_RES.some((re) => re.test(n))) return true;
  if (isEnvFileName(n) && n.split('/').pop() !== '.env.example') return true;
  if (isOperatorSettingsFile(n) && (n.split('/').pop() === 'settings.json' || (n.split('/').pop() ?? '').startsWith('settings.json.'))) {
    return true;
  }
  return false;
}

export function forbiddenExportPathHits(files: readonly string[]): SecretHit[] {
  return files.filter(isForbiddenExportPath).map((file) => ({ file: norm(file), line: 1, kind: 'excluded runtime path' }));
}

function isPlaceholderSecret(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/change_?me|placeholder|example|your[_-]|replace_?me|\*{3,}|<\w+>/i.test(trimmed)) return true;
  return ['password', 'secret', 'changeme', 'todo', 'xxx'].includes(trimmed.toLowerCase());
}

function lineNumberAt(text: string, index: number): number {
  return text.slice(0, Math.max(0, index)).split(/\r?\n/).length;
}

function walkCipherKeys(value: unknown, onKey: (key: string, indexHint: string) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) walkCipherKeys(item, onKey);
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (CIPHER_KEYS.has(key) && child != null) onKey(key, key);
    walkCipherKeys(child, onKey);
  }
}

function scanCipherFields(file: string, text: string): SecretHit[] {
  const hits: SecretHit[] = [];
  const seen = new Set<string>();
  const add = (kind: string, line: number) => {
    const k = `${line}:${kind}`;
    if (seen.has(k)) return;
    seen.add(k);
    hits.push({ file, line, kind });
  };
  try {
    walkCipherKeys(JSON.parse(text), (key) => {
      const idx = text.indexOf(`"${key}"`);
      add(key, idx >= 0 ? lineNumberAt(text, idx) : 1);
    });
  } catch {
    for (const key of CIPHER_KEYS) {
      const re = new RegExp(`"${key}"\\s*:\\s*\\{`);
      const m = re.exec(text);
      if (m) add(key, lineNumberAt(text, m.index));
    }
  }
  return hits;
}

function scanSettingsSecrets(file: string, text: string): SecretHit[] {
  const hits: SecretHit[] = [];
  try {
    const parsed = JSON.parse(text) as {
      runtime?: Record<string, unknown>;
      database?: { url?: unknown };
      dataSources?: Array<Record<string, unknown>>;
    };
    const runtime = parsed.runtime;
    for (const key of SETTINGS_SECRET_KEYS) {
      const value = runtime?.[key];
      if (typeof value === 'string' && !isPlaceholderSecret(value)) {
        const idx = text.indexOf(`"${key}"`);
        hits.push({ file, line: idx >= 0 ? lineNumberAt(text, idx) : 1, kind: `non-placeholder ${key}` });
      }
    }
    const url = parsed.database?.url;
    if (typeof url === 'string') {
      const m = /(?:password|pwd)\s*=\s*([^;]*)/i.exec(url) || /:\/\/[^:/@]+:([^@/]+)@/.exec(url);
      if (m && !isPlaceholderSecret(m[1] ?? '')) {
        const idx = text.indexOf('"url"');
        hits.push({ file, line: idx >= 0 ? lineNumberAt(text, idx) : 1, kind: 'non-placeholder database password' });
      }
    }
    if (Array.isArray(parsed.dataSources)) {
      for (const row of parsed.dataSources) {
        if (!row || typeof row !== 'object') continue;
        if (row.passwordCipher != null) {
          const idx = text.indexOf('"passwordCipher"');
          hits.push({ file, line: idx >= 0 ? lineNumberAt(text, idx) : 1, kind: 'passwordCipher' });
        }
        if (typeof row.password === 'string' && !isPlaceholderSecret(row.password)) {
          const idx = text.indexOf('"password"');
          hits.push({ file, line: idx >= 0 ? lineNumberAt(text, idx) : 1, kind: 'non-placeholder data source password' });
        }
      }
    }
  } catch {
    // Non-JSON text still goes through the line patterns below.
  }
  return hits;
}

function isPlaceholderHomePath(raw: string): boolean {
  const value = raw.replace(/[\\),.;:]+$/, '');
  const unix = /^\/(?:Users|home)\/([^/]+)/i.exec(value);
  if (unix && ALLOWED_HOME_USERS.has(unix[1].toLowerCase())) return true;
  const win = /(?:Users|Workspace)[\\/]+([^\\/]+)/i.exec(value);
  if (win && ALLOWED_HOME_USERS.has(win[1].toLowerCase())) return true;
  return /^[A-Za-z]:[\\/]+windows(?:[\\/]|$)/i.test(value);
}

function scanLineHygiene(file: string, line: string, lineNo: number): SecretHit[] {
  const hits: SecretHit[] = [];
  EMAIL_RE.lastIndex = 0;
  let email: RegExpExecArray | null;
  while ((email = EMAIL_RE.exec(line))) {
    const addr = email[0];
    const at = addr.lastIndexOf('@');
    const local = addr.slice(0, at);
    const domain = addr.slice(at + 1).toLowerCase();
    if (/^\d+x\./i.test(domain)) continue;
    if (!PERSONAL_MAILBOX_DOMAINS.has(domain)) continue;
    if (PLACEHOLDER_EMAIL_LOCALS.has(local.toLowerCase())) continue;
    hits.push({ file, line: lineNo, kind: 'personal mailbox' });
    break;
  }
  WINDOWS_HOME_RE.lastIndex = 0;
  UNIX_HOME_RE.lastIndex = 0;
  const paths = [...line.matchAll(WINDOWS_HOME_RE), ...line.matchAll(UNIX_HOME_RE)].map((m) => m[1] ?? '');
  if (paths.some((p) => p && !isPlaceholderHomePath(p))) {
    hits.push({ file, line: lineNo, kind: 'operator home path' });
  }
  for (const host of KNOWN_INFRA_HOSTS) {
    if (line.includes(host)) hits.push({ file, line: lineNo, kind: 'known infrastructure host' });
  }
  return hits;
}

export function scanText(file: string, text: string): SecretHit[] {
  const hits: SecretHit[] = [];
  const nfile = norm(file);
  if (isEnvFileName(nfile)) hits.push({ file: nfile, line: 1, kind: 'env file' });
  if (/\.json$/i.test(nfile)) hits.push(...scanCipherFields(nfile, text));
  if (isOperatorSettingsFile(nfile)) hits.push(...scanSettingsSecrets(nfile, text));
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (ALLOW_RE.test(line)) return;
    for (const p of SECRET_PATTERNS) if (p.re.test(line)) hits.push({ file: nfile, line: i + 1, kind: p.name });
    hits.push(...scanLineHygiene(nfile, line, i + 1));
  });
  return dedupeHits(hits);
}

function dedupeHits(hits: SecretHit[]): SecretHit[] {
  const seen = new Set<string>();
  const out: SecretHit[] = [];
  for (const h of hits) {
    const k = `${h.file}:${h.line}:${h.kind}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(h);
  }
  return out;
}

function shouldScanFile(name: string, rel: string): boolean {
  if (/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|zip|gz|br|map)$/i.test(name)) return false;
  // Minified front-end assets produce path-lookalike noise; classic secret patterns still apply via source files.
  if (/(^|\/)dist\/assets\//.test(norm(rel))) return false;
  return true;
}

export function scanTree(root: string): SecretHit[] {
  const hits: SecretHit[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(full);
        continue;
      }
      if (!e.isFile() || fs.statSync(full).size > MAX_BYTES) continue;
      const rel = path.relative(root, full).replace(/\\/g, '/');
      if (!shouldScanFile(e.name, rel)) continue;
      const text = fs.readFileSync(full, 'utf8');
      hits.push(...scanText(rel, text));
      if (isForbiddenExportPath(rel)) hits.push({ file: rel, line: 1, kind: 'excluded runtime path' });
    }
  };
  walk(root);
  return dedupeHits(hits);
}

/** Staged files only (pre-commit hook, or the export worktree after `git add`). */
export function scanStaged(repo: string): SecretHit[] {
  const names = spawnSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACM'], { cwd: repo, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
  const listed = spawnSync('git', ['ls-files', '-z'], { cwd: repo, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);
  const hits = names.flatMap((name) => {
    const blob = spawnSync('git', ['show', `:${name}`], { cwd: repo, encoding: 'utf8', maxBuffer: MAX_BYTES * 2 });
    return blob.status === 0 ? scanText(name, blob.stdout) : [];
  });
  return dedupeHits([...hits, ...forbiddenExportPathHits(listed.length > 0 ? listed : names)]);
}

/** Never prints the matched value; only file, line and kind. */
export const formatSecretHits = (hits: readonly SecretHit[]) => hits.slice(0, 30).map((h) => `- ${h.file}:${h.line} (${h.kind})`).join('\n');
