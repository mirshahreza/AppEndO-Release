import fs from 'node:fs';
import path from 'node:path';

/**
 * Machine-local directories that must not ship in the public snapshot.
 * A clean template may sit directly inside one of these directories
 * (README.md or .gitkeep). Any other file is a failed export.
 */
export const OSS_RUNTIME_RESIDUE_PREFIXES = [
  'packages-storage',
  'plugins-storage',
  'runtime/package-artifacts',
  'logs',
  '.ai-session-work',
  'workspace/overnight',
  'workspace/endo',
  'workspace/models',
  'workspace/temp',
  'workspace/feedback-attachments',
  'workspace/designer/audit',
  'workspace/designer/preview-logs',
  'workspace/designer/drafts',
  'workspace/designer/connectors',
  'workspace/designer/exports',
  'workspace/designer/comments',
  'workspace/designer/staging-tokens',
  'workspace/functional-pass',
  'workspace/smoke-pass',
  'workspace/optimization-pass',
  'workspace/qa-artifacts',
  'workspace/qa-runners',
  'workspace/ui-visual-pass',
  'workspace/ui-responsive-pass',
  'workspace/private-vertical-i18n-pass',
  // Legacy designer working tree. The product reads workspace/designer, not this directory.
  'runtime/designer',
] as const;

const RUNTIME_TEMPLATE_BASENAMES = new Set(['readme.md', '.gitkeep']);

const TEXT_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.jsonl', '.ndjson',
  '.html', '.css', '.md', '.sql', '.svg', '.txt', '.yml', '.yaml', '.log',
  '.example', '.csv', '.xml', '.toml', '.ini', '.env', '.mdx',
  '.vue', '.scss', '.graphql',
  '.cache', '.props', '.targets', '.cs', '.csproj', '.sln', '.editorconfig',
]);

const BARE_TEXT_NAMES = new Set([
  'dockerfile', 'license', 'makefile', 'readme', '.gitignore', '.gitattributes', '.dockerignore',
]);

/** Product and RFC 2606 placeholders, plus UI sample domains already in kept source. */
const ALLOWED_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'append.os',
  'company.com',
  'email.com',
  'users.noreply.github.com',
]);

const ALLOWED_EMAIL_SUFFIXES = ['.test', '.local', '.invalid', '.example', '.localhost'];

const PLACEHOLDER_PASSWORD_VALUES = new Set([
  'pgpassword',
  'your_postgres_password',
  'password',
  'example',
  'change_me',
  'changeme',
]);

const JWT_RE = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const VERTICAL_PRODUCT_RE = /private-vertical/i;
const VERTICAL_WORD_RE = /(?:^|[^A-Za-z0-9])vertical(?:[^A-Za-z0-9]|$)/i;
const PERSIAN_VERTICAL_RE = /محصول-خصوصی|حویتی/;
const PASSWORD_PARAM_RE = /password=([^;\s"'\\]*)/gi;

/**
 * Absolute Windows paths and Unix home directories.
 * v0.0.17 missed these because this check ran only on `.env*` files, so scripts,
 * generated output, and MSBuild `obj/` text were never scanned. Several
 * `obj/` artifacts are also outside the text-extension set (`.cache`), which is
 * why excluding `obj/` and `bin/` is required in addition to the content scan.
 *
 * A drive letter is a real path only when a directory segment of at least two
 * characters follows the slash and another separator follows that segment.
 * The character before the drive letter must not be an identifier or `?`, so a
 * minified ternary or regex literal is not a path. Minified `dist` bundles are
 * stricter and only report well-known machine roots (`Users`, `Workspace`,
 * `Projects`, `Documents and Settings`, and Unix home directories).
 */
const WINDOWS_ABS_RE = /(?:^|[^A-Za-z0-9_$?])([A-Za-z]:[\\/]+(?:Documents and Settings|[A-Za-z0-9._-]{2,})[\\/]+[^\s"'`<>]*)/gi;
const WINDOWS_BUNDLE_RE = /(?:^|[^A-Za-z0-9_$?])([A-Za-z]:[\\/]+(?:Users|Workspace|Projects|Documents and Settings)[\\/]+[^\s"'`<>]*)/gi;
const HOME_ABS_RE = /(?:^|[^\w])(\/(?:Users|home)\/[A-Za-z0-9._-]{2,})/g;
const HOME_BUNDLE_RE = /(?:^|[^\w])(\/(?:Users|home)\/[A-Za-z0-9._-]{2,}\/)/g;
const ALLOWED_WINDOWS_PATH_RE = /^[A-Za-z]:[\\/]+windows(?:[\\/]|$)/i;
const ALLOWED_HOME_PATH_RE = /^\/(?:Users|home)\/(?:deploy|user|example|username)(?:\/|$)/i;

const SCRATCH_BASENAME_RE = /^(?:_debug|_tmp|_probe|tmp-)/i;
const ODD_SEED_BASENAME_RE = /boob|ass-gate/i;

/** Operator QA passwords that must not appear in an exported doc or script. */
export const DOCUMENTED_OPERATOR_PASSWORDS = ['MyP#ssC0de', 'P#ssC0de', 'Sm0ke!Passw0rd', 'Passw0rd!123'] as const;
export const DOCUMENTED_PASSWORD_PLACEHOLDER = '<your-admin-password>';

const SKIP_WALK_DIRS = new Set(['node_modules', '.git']);
const MAX_SCAN_BYTES = 8 * 1024 * 1024;

export type PublicSnapshotViolation = { relPath: string; reason: string };

function normalizeRel(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

function snapshotRel(filePath: string): string {
  const norm = normalizeRel(filePath);
  return norm.toLowerCase().startsWith('source/') ? norm.slice('source/'.length) : norm;
}

/**
 * True when the path is a runtime directory at the snapshot root
 * (`packages-storage/...`, or `source/packages-storage/...` in the published tree).
 * A nested source folder such as `src/features/logs` does not match.
 */
export function isOssRuntimeResiduePath(filePath: string): boolean {
  const rel = snapshotRel(filePath).toLowerCase();
  if (!rel) return false;
  return OSS_RUNTIME_RESIDUE_PREFIXES.some((prefix) => {
    const p = prefix.toLowerCase();
    return rel === p || rel.startsWith(`${p}/`);
  });
}

/** README.md or .gitkeep placed directly in a residue directory, not deeper. */
export function isAllowlistedRuntimeTemplate(relPath: string): boolean {
  const parts = snapshotRel(relPath).split('/').filter(Boolean);
  const base = parts[parts.length - 1]?.toLowerCase() ?? '';
  if (!RUNTIME_TEMPLATE_BASENAMES.has(base) || parts.length < 2) return false;
  const parent = parts.slice(0, -1).join('/').toLowerCase();
  return OSS_RUNTIME_RESIDUE_PREFIXES.some((prefix) => parent === prefix.toLowerCase());
}

/** Root settings.json and settings.json.* — never a nested page-module file. */
export function isOperatorSettingsSnapshotFile(relFile: string): boolean {
  const norm = normalizeRel(relFile);
  if (norm.includes('/')) return false;
  return norm === 'settings.json' || norm.startsWith('settings.json.');
}

function isShippedSettingsSnapshot(relFile: string): boolean {
  const norm = normalizeRel(relFile);
  const base = norm.split('/').pop() ?? '';
  const parent = norm.slice(0, Math.max(0, norm.length - base.length)).replace(/\/$/, '');
  const atRoot = parent === '' || parent === 'source';
  if (!atRoot) return false;
  if (base === 'settings.json' || base.startsWith('settings.json.')) return true;
  return /^settings\.[^/]+\.json$/i.test(base);
}

function isEnvFile(relFile: string): boolean {
  const base = normalizeRel(relFile).split('/').pop()?.toLowerCase() ?? '';
  return base === '.env' || base.startsWith('.env.');
}

export type MachineLocalPathScan = 'source' | 'bundle';

function considerMachinePath(hits: string[], seen: Set<string>, raw: string): void {
  const value = raw.replace(/[\\),.;:]+$/, '');
  if (!value || ALLOWED_WINDOWS_PATH_RE.test(value) || ALLOWED_HOME_PATH_RE.test(value)) return;
  const key = value.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  hits.push(value);
}

function collectMachinePathHits(re: RegExp, text: string, consider: (raw: string) => void): void {
  re.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) consider(match[1] ?? '');
}

/**
 * `source` scans scripts and docs for any real absolute path.
 * `bundle` scans minified `dist` output and only reports well-known machine roots.
 */
export function findMachineLocalPaths(text: string, scan: MachineLocalPathScan = 'source'): string[] {
  const hits: string[] = [];
  const seen = new Set<string>();
  const consider = (raw: string): void => considerMachinePath(hits, seen, raw);
  if (scan === 'bundle') {
    collectMachinePathHits(WINDOWS_BUNDLE_RE, text, consider);
    collectMachinePathHits(HOME_BUNDLE_RE, text, consider);
    return hits;
  }
  collectMachinePathHits(WINDOWS_ABS_RE, text, consider);
  collectMachinePathHits(HOME_ABS_RE, text, consider);
  return hits;
}

/** Minified Vite/esbuild output. Regex literals in these files look like drive paths. */
export function isMinifiedBundleOutputRel(relFile: string): boolean {
  const norm = normalizeRel(relFile).toLowerCase();
  const inDist = norm === 'dist' || norm.startsWith('dist/') || norm.includes('/dist/');
  if (!inDist) return false;
  return /\.(?:js|cjs|map)$/.test(norm);
}

/**
 * External sourcemaps under `dist/`. `dist/server.cjs.map` is larger than the
 * text scan cap and includes original source text, so a machine path inside it
 * would ship without being scanned. The public export omits these files.
 */
export function isPublicSnapshotSourcemap(filePath: string): boolean {
  const norm = normalizeRel(filePath).toLowerCase();
  if (!norm.endsWith('.map')) return false;
  return norm.startsWith('dist/') || norm.includes('/dist/');
}

/** Copy a production `dist/` tree into the public snapshot without sourcemaps. */
export function copyPublicReleaseDist(srcDist: string, destDist: string): void {
  fs.rmSync(destDist, { recursive: true, force: true });
  fs.cpSync(srcDist, destDist, {
    recursive: true,
    // `srcDist` is the dist root, so its absolute path is not always named dist/.
    filter: (src) => !src.replace(/\\/g, '/').toLowerCase().endsWith('.map'),
  });
}

/** Scratch probes, logo dumps, and oddly named workflow seeds. */
export function isScratchExportRel(relFile: string): boolean {
  const norm = normalizeRel(relFile);
  const base = norm.split('/').pop() ?? '';
  if (!base) return false;
  if (SCRATCH_BASENAME_RE.test(base)) return true;
  if (/^tmp-logo/i.test(base)) return true;
  if (/workspaceprojects/i.test(base) && /\.png$/i.test(base)) return true;
  if (norm.toLowerCase().includes('seed-workflow-machines/') && ODD_SEED_BASENAME_RE.test(base)) return true;
  return false;
}

/** .NET `obj/` and `bin/` trees. Their text embeds the machine that built them. */
export function isBuildOutputRel(relFile: string): boolean {
  return normalizeRel(relFile).split('/').some((part) => {
    const lower = part.toLowerCase();
    return lower === 'obj' || lower === 'bin';
  });
}

export function findDocumentedOperatorPasswords(text: string): string[] {
  return DOCUMENTED_OPERATOR_PASSWORDS.filter((secret) => text.includes(secret));
}

export function scrubDocumentedOperatorPasswords(text: string): string {
  let next = text;
  for (const secret of DOCUMENTED_OPERATOR_PASSWORDS) {
    if (!next.includes(secret)) continue;
    next = next.split(secret).join(DOCUMENTED_PASSWORD_PLACEHOLDER);
  }
  return next;
}

export function isPlaceholderSecret(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /change_?me/i.test(trimmed);
}

export function isPlaceholderPassword(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/change_?me/i.test(trimmed)) return true;
  return PLACEHOLDER_PASSWORD_VALUES.has(trimmed.toLowerCase());
}

export function isAllowedPlaceholderEmail(email: string): boolean {
  const at = email.lastIndexOf('@');
  if (at <= 0) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  if (!domain || domain.startsWith('.') || domain.includes('..')) return false;
  // Retina filenames such as a@2x.png are not mailboxes.
  if (/^\d+x\./i.test(domain)) return true;
  if (local.toLowerCase() === 'git' && domain === 'github.com') return true;
  if (ALLOWED_EMAIL_DOMAINS.has(domain)) return true;
  return ALLOWED_EMAIL_SUFFIXES.some((suffix) => domain.endsWith(suffix));
}

export function findDisallowedPersonalEmails(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  EMAIL_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = EMAIL_RE.exec(text))) {
    const email = match[0];
    if (isAllowedPlaceholderEmail(email)) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(email);
  }
  return found;
}

export function findPrivateVerticalTerms(text: string): string[] {
  const hits: string[] = [];
  if (VERTICAL_PRODUCT_RE.test(text)) hits.push('private-vertical');
  if (VERTICAL_WORD_RE.test(text)) hits.push('vertical');
  if (PERSIAN_VERTICAL_RE.test(text)) hits.push('private-vertical-script');
  return hits;
}

export function findSettingsSnapshotSecretIssues(text: string): string[] {
  const issues: string[] = [];
  if (JWT_RE.test(text)) issues.push('jwt-like token');
  PASSWORD_PARAM_RE.lastIndex = 0;
  let password: RegExpExecArray | null;
  while ((password = PASSWORD_PARAM_RE.exec(text))) {
    if (!isPlaceholderPassword(password[1] ?? '')) issues.push('non-placeholder database password');
  }
  try {
    const parsed = JSON.parse(text) as {
      runtime?: { accessTokenSecret?: unknown; refreshTokenSecret?: unknown };
      dataSources?: Array<{ passwordCipher?: unknown }>;
    };
    const runtime = parsed.runtime;
    for (const key of ['accessTokenSecret', 'refreshTokenSecret'] as const) {
      const value = runtime?.[key];
      if (typeof value === 'string' && !isPlaceholderSecret(value)) {
        issues.push(`non-placeholder ${key}`);
      }
    }
    if (Array.isArray(parsed.dataSources)) {
      for (const row of parsed.dataSources) {
        if (row && typeof row === 'object' && row.passwordCipher) issues.push('passwordCipher blob');
      }
    }
  } catch {
    // Non-JSON settings text still contributes the regex hits above.
  }
  return [...new Set(issues)];
}

function skipGeneralEmailScan(relPath: string): boolean {
  const norm = normalizeRel(relPath).toLowerCase();
  if (norm === 'package-lock.json' || norm.endsWith('/package-lock.json')) return true;
  if (norm === 'npm-shrinkwrap.json' || norm.endsWith('/npm-shrinkwrap.json')) return true;
  if (norm.startsWith('dist/') || norm.includes('/dist/')) return true;
  if (norm.includes('/__tests__/')) return true;
  return /\.(test|spec)\.(tsx?|jsx?|mts|cts)$/.test(norm);
}

function textLooksScannable(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (BARE_TEXT_NAMES.has(lower)) return true;
  const dot = lower.lastIndexOf('.');
  if (dot === -1) return false;
  return TEXT_EXT.has(lower.slice(dot));
}

function omitPackageLockIntegrityHashes(text: string): string {
  return text.replace(/"integrity"\s*:\s*"(?:\\.|[^"\\])*"/g, '"integrity":""');
}

function pushViolation(hits: PublicSnapshotViolation[], relPath: string, reason: string): void {
  hits.push({ relPath, reason });
}

export function collectPublicSnapshotViolations(rootDir: string): PublicSnapshotViolation[] {
  const hits: PublicSnapshotViolation[] = [];

  const walk = (absDir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_WALK_DIRS.has(entry.name)) continue;
      const full = path.join(absDir, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (rel.toLowerCase().endsWith('.log')) {
        pushViolation(hits, rel, 'runtime log file');
        continue;
      }
      if (isBuildOutputRel(rel)) {
        pushViolation(hits, rel, 'build output directory');
        continue;
      }
      if (isScratchExportRel(rel)) {
        pushViolation(hits, rel, 'scratch or debug file');
        continue;
      }
      if (isOssRuntimeResiduePath(rel) && !isAllowlistedRuntimeTemplate(rel)) {
        pushViolation(hits, rel, 'excluded runtime path');
        continue;
      }
      const base = rel.split('/').pop() ?? '';
      if (isOperatorSettingsSnapshotFile(base) && (rel === base || rel === `source/${base}`)) {
        pushViolation(hits, rel, 'operator settings snapshot');
        continue;
      }
      const bundleOutput = isMinifiedBundleOutputRel(rel);
      if (!textLooksScannable(entry.name) && !bundleOutput) continue;
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        continue;
      }
      if (size > MAX_SCAN_BYTES) {
        // A sourcemap this large cannot be scanned, so it must not ship.
        if (isPublicSnapshotSourcemap(rel)) pushViolation(hits, rel, 'unscanned sourcemap');
        continue;
      }
      let raw = '';
      try {
        raw = fs.readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      const isPackageLock = entry.name === 'package-lock.json';
      const text = isPackageLock ? omitPackageLockIntegrityHashes(raw) : raw;
      const vertical = findPrivateVerticalTerms(text);
      if (vertical.length > 0) {
        pushViolation(hits, rel, `private vertical term (${vertical.join(', ')})`);
      }
      if (text.includes('son.ir') || text.includes('@gmail.com')) {
        pushViolation(hits, rel, 'personal contact domain');
      }
      if (!skipGeneralEmailScan(rel)) {
        const emails = findDisallowedPersonalEmails(text);
        if (emails.length > 0) {
          pushViolation(hits, rel, `personal email (${emails.slice(0, 3).join(', ')})`);
        }
      }
      if (isShippedSettingsSnapshot(rel)) {
        const secrets = findSettingsSnapshotSecretIssues(text);
        if (secrets.length > 0) {
          pushViolation(hits, rel, `settings secret (${secrets.join(', ')})`);
        }
      }
      const machinePaths = findMachineLocalPaths(text, bundleOutput ? 'bundle' : 'source');
      if (machinePaths.length > 0) {
        pushViolation(
          hits,
          rel,
          isEnvFile(rel) ? 'machine-local path in env file' : 'machine-local path',
        );
      }
      if (findDocumentedOperatorPasswords(text).length > 0) {
        pushViolation(hits, rel, 'documented operator password');
      }
    }
  };

  walk(rootDir);
  return hits;
}

export function assertPublicSnapshotExportClean(rootDir: string): void {
  const hits = collectPublicSnapshotViolations(rootDir);
  if (hits.length === 0) return;
  const preview = hits
    .slice(0, 30)
    .map((hit) => `${hit.relPath} (${hit.reason})`)
    .join('\n');
  const more = hits.length > 30 ? `\n… +${hits.length - 30} more` : '';
  throw new Error(`Public snapshot guard failed:\n${preview}${more}`);
}

function stripNonPlaceholderPassword(url: string): string {
  return url
    .replace(/;?password=([^;]*)/gi, (full, value: string) => (isPlaceholderPassword(value) ? full : ''))
    .replace(/;;+/g, ';')
    .replace(/;$/, '');
}

/** Rewrite a settings JSON body so tokens and passwords are placeholders. */
export function scrubSettingsSnapshotSecrets(text: string): string {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return text;
  }
  const runtime = parsed.runtime;
  if (runtime && typeof runtime === 'object') {
    const row = runtime as Record<string, unknown>;
    if (typeof row.accessTokenSecret === 'string' && !isPlaceholderSecret(row.accessTokenSecret)) {
      row.accessTokenSecret = 'dev_access_token_secret_change_me';
    }
    if (typeof row.refreshTokenSecret === 'string' && !isPlaceholderSecret(row.refreshTokenSecret)) {
      row.refreshTokenSecret = 'dev_refresh_token_secret_change_me';
    }
  }
  const database = parsed.database;
  if (database && typeof database === 'object') {
    const row = database as Record<string, unknown>;
    if (typeof row.url === 'string') row.url = stripNonPlaceholderPassword(row.url);
  }
  if (Array.isArray(parsed.dataSources)) {
    for (const source of parsed.dataSources) {
      if (!source || typeof source !== 'object') continue;
      const row = source as Record<string, unknown>;
      if ('passwordCipher' in row) delete row.passwordCipher;
      if (typeof row.password === 'string' && !isPlaceholderPassword(row.password)) {
        row.password = 'change_me';
      }
    }
  }
  return `${JSON.stringify(parsed, null, 2)}\n`;
}

const SHIPPED_SETTINGS_NAMES = new Set([
  'settings.example.json',
  'settings.recommended.json',
  'settings.install.json',
]);

/** Placeholder-only pass for the settings templates that are allowed to ship. */
export function scrubShippedSettingsSnapshots(sourceRoot: string): void {
  for (const name of SHIPPED_SETTINGS_NAMES) {
    const abs = path.join(sourceRoot, name);
    if (!fs.existsSync(abs)) continue;
    const raw = fs.readFileSync(abs, 'utf8');
    if (findSettingsSnapshotSecretIssues(raw).length === 0) continue;
    const next = scrubSettingsSnapshotSecrets(raw);
    if (next !== raw) fs.writeFileSync(abs, next, 'utf8');
  }
}

function walkTextFiles(rootDir: string, visit: (abs: string, rel: string) => void): void {
  const walk = (absDir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIP_WALK_DIRS.has(entry.name)) continue;
      const full = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!textLooksScannable(entry.name)) continue;
      visit(full, path.relative(rootDir, full).replace(/\\/g, '/'));
    }
  };
  walk(rootDir);
}

/** Replace operator QA passwords in exported docs and scripts. The private tree is unchanged. */
export function scrubExportedDocScriptPasswords(sourceRoot: string): number {
  let changed = 0;
  for (const dirName of ['docs', 'scripts']) {
    const dir = path.join(sourceRoot, dirName);
    if (!fs.existsSync(dir)) continue;
    walkTextFiles(dir, (abs) => {
      const raw = fs.readFileSync(abs, 'utf8');
      const next = scrubDocumentedOperatorPasswords(raw);
      if (next === raw) return;
      fs.writeFileSync(abs, next, 'utf8');
      changed += 1;
    });
  }
  return changed;
}

/** Empty package-storage template. Other runtime directories are omitted. */
export function writeOssRuntimeTemplates(sourceRoot: string): void {
  const dir = path.join(sourceRoot, 'packages-storage');
  fs.mkdirSync(dir, { recursive: true });
  const readme = [
    '# Package storage',
    '',
    'This directory is empty in the public snapshot.',
    'The application creates runtime files here after packages are installed.',
    'Do not commit local events, artifacts, or logs.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'README.md'), readme, 'utf8');
  fs.writeFileSync(path.join(dir, '.gitkeep'), '', 'utf8');
}
