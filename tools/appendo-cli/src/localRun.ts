import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertChangeTargetIsNotLegacy } from '../../../scripts/release-cut/numberedChanges';
import { gnuTar } from './artifact';
import { APP_PORT_BASE, HMR_PORT_BASE, SLOT_COUNT, isPortFree, readRegistry, registryPath } from './instances';
import type { ProductFile } from './products';
import { CliError, appendoHome, isPidAlive, readJsonFile, writeJsonFile } from './util';

/**
 * `appendo run-release <product> [version]` / `appendo stop-release <product>`:
 * run the EXACT release archive on this machine, against the local dev database, with nothing that
 * reaches the outside world (no background jobs, scheduler, SMS, push or email), on its own port.
 * Everything it writes lives in `~/.appendo/local/<product>-<version>-<hash12>/`, never in a repo or archive.
 */

/** The local dev database the released app connects to (override with --sql-host / --database). */
export const LOCAL_SQL_HOST = 'localhost\\SQL2025';
export const LOCAL_DATABASE = 'AppEnd';
/** The sa password is read from this variable (process env, else the Windows User env). Never written or printed. */
export const SQL_PASSWORD_ENV = 'MSSQL_SA_PASSWORD';
/** Own port range: not the dev chat slots (1000-1019, HMR 1100-1119) and not the server slots (3000, 3001). */
export const LOCAL_PORT_FROM = 4100;
export const LOCAL_PORT_TO = 4199;
/** Pages that must answer 200 before the run is reported as up. */
export const KEY_PAGES = ['/', '/api/ready', '/api/about'] as const;

const GUARD_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'no-legacy-guard.cjs');

export const localRoot = (env: NodeJS.ProcessEnv = process.env) => path.join(appendoHome(env), 'local');
export const runRecordFile = (productId: string, env: NodeJS.ProcessEnv = process.env) => path.join(localRoot(env), `${productId}.run.json`);

export type LocalRunRecord = {
  product: string;
  version: string;
  hash: string;
  pid: number;
  port: number;
  url: string;
  folder: string;
  appDir: string;
  log: string;
  database: string;
  sqlHost: string;
  startedAt: string;
};

// ---------- which archive ----------

export type ArchiveInfo = { file: string; product: string; version: string; hash12: string; mtimeMs: number };
const ARCHIVE_NAME = /^([a-z][a-z0-9-]*)-(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)-([0-9a-f]{12})\.tar\.gz$/;

export function listArchives(productId: string, env: NodeJS.ProcessEnv = process.env): ArchiveInfo[] {
  const dir = path.join(appendoHome(env), 'artifacts');
  if (!fs.existsSync(dir)) return [];
  const out: ArchiveInfo[] = [];
  for (const name of fs.readdirSync(dir)) {
    const m = ARCHIVE_NAME.exec(name);
    if (!m || m[1] !== productId) continue;
    const file = path.join(dir, name);
    out.push({ file, product: m[1], version: m[2], hash12: m[3], mtimeMs: fs.statSync(file).mtimeMs });
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/** A version typed by the user, else the archive of the last release run of this product, else the newest archive. */
export function pickArchive(productId: string, options: { version?: string; envName?: string }, env: NodeJS.ProcessEnv = process.env): ArchiveInfo {
  const all = listArchives(productId, env);
  if (all.length === 0) throw new CliError(`No release archive for ${productId} in ${path.join(appendoHome(env), 'artifacts')}. Build one first: npm run appendo -- release ${productId} <env>`);
  if (options.version) {
    const hit = all.find((a) => a.version === options.version);
    if (!hit) throw new CliError(`No archive for ${productId} ${options.version}. Known: ${[...new Set(all.map((a) => a.version))].join(', ')}`);
    return hit;
  }
  const last = readJsonFile<{ archive?: string } | null>(path.join(appendoHome(env), 'runs', `${productId}-${options.envName ?? 'prod'}.json`), null);
  const lastName = last?.archive ? path.basename(last.archive) : '';
  return all.find((a) => path.basename(a.file) === lastName) ?? all[0];
}

export function archiveInfoFromFile(file: string): ArchiveInfo {
  const m = ARCHIVE_NAME.exec(path.basename(file));
  if (!m) throw new CliError(`Not a release archive name: ${path.basename(file)}`);
  return { file, product: m[1], version: m[2], hash12: m[3], mtimeMs: fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0 };
}

// ---------- extract ----------

/** GNU tar of Git for Windows reads backslashes in paths as escapes (\\a, \\r): hand it forward slashes. */
export const fwd = (p: string) => p.replace(/\\/g, '/');

/** Extract the archive as it is (once per archive); the marker says it finished. Returns the release folder. */
export function extractArchive(archive: ArchiveInfo, folder: string, env: NodeJS.ProcessEnv = process.env, log: (s: string) => void = () => undefined): string {
  const releaseDir = path.join(folder, 'release');
  const marker = path.join(folder, '.extracted');
  if (fs.existsSync(marker) && fs.existsSync(path.join(releaseDir, 'appendo-artifact.json'))) return releaseDir;
  fs.rmSync(releaseDir, { recursive: true, force: true });
  fs.mkdirSync(releaseDir, { recursive: true });
  log(`extracting ${path.basename(archive.file)}`);
  const tar = gnuTar(env);
  const r = spawnSync(tar.cmd, [...tar.args, '-xzf', fwd(archive.file), '-C', fwd(releaseDir)], { env: tar.env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new CliError(`tar could not extract ${path.basename(archive.file)}: ${`${r.stderr ?? ''}${r.error ? r.error.message : ''}`.trim().slice(-600)}`);
  const info = readJsonFile<{ product?: string; version?: string; hash?: string } | null>(path.join(releaseDir, 'appendo-artifact.json'), null);
  if (!info?.hash || !info.hash.startsWith(archive.hash12) || info.version !== archive.version) {
    throw new CliError(`${path.basename(archive.file)} does not match its own appendo-artifact.json (version ${info?.version ?? '?'}, hash ${info?.hash?.slice(0, 12) ?? '?'}).`);
  }
  fs.writeFileSync(marker, `${info.hash}\n`);
  return releaseDir;
}

// ---------- settings (local run folder only) ----------

export type LocalSettingsInput = {
  productId: string;
  port: number;
  sqlHost: string;
  database: string;
  accessTokenSecret: string;
  refreshTokenSecret: string;
};

/**
 * The settings of the local run: the dev database, production mode, no worker capability, scheduler and
 * email off. The sa password is not here: the data source names the variable it is read from.
 */
export function buildLocalSettings(i: LocalSettingsInput): Record<string, unknown> {
  const capabilities = ['service', 'platform'];
  return {
    database: { provider: 'sqlserver', url: `sqlserver://${i.sqlHost};database=${i.database};user=sa;encrypt=true;trustServerCertificate=true` },
    dataSources: [{
      id: 'ds_default_local', name: 'default-db', type: 'SQL Server', host: i.sqlHost, port: 0, database: i.database, username: 'sa',
      passwordEnvKey: SQL_PASSWORD_ENV, encrypt: true, trustServerCertificate: true, pooling: true, status: 'connected', isDefault: true,
    }],
    runtime: {
      nodeEnv: 'production', port: i.port, appUrl: `http://localhost:${i.port}`,
      accessTokenSecret: i.accessTokenSecret, refreshTokenSecret: i.refreshTokenSecret,
      databaseProvider: 'sqlserver', disableHmr: true, hmrPort: 0, logLevel: 'info', nodeRole: 'standalone',
      nodeName: `run-local-${i.productId}`, capabilities,
    },
    // `completedAt` is what the app reads as "install done"; without it the app starts its install wizard (503 on /api/ready).
    install: { pending: false, completedAt: new Date().toISOString(), databaseInitialized: true, capabilities, nodeName: `run-local-${i.productId}` },
    scheduler: { enabled: false, tickIntervalSec: 60, defaultTimezone: 'UTC', missedRunPolicy: 'skip', tasks: [] },
    email: { smtpEnabled: false },
    plugins: [],
  };
}

/** Write settings.json into the run folder (owner-only). Secrets of an earlier start are kept, so sessions survive a restart. */
export function writeLocalSettings(file: string, input: Omit<LocalSettingsInput, 'accessTokenSecret' | 'refreshTokenSecret'>): Record<string, unknown> {
  const old = readJsonFile<{ runtime?: { accessTokenSecret?: string; refreshTokenSecret?: string } } | null>(file, null);
  const rnd = () => crypto.randomBytes(32).toString('hex');
  const settings = buildLocalSettings({ ...input, accessTokenSecret: old?.runtime?.accessTokenSecret || rnd(), refreshTokenSecret: old?.runtime?.refreshTokenSecret || rnd() });
  writeJsonFile(file, settings);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // Windows: the folder is in the user's profile already.
  }
  return settings;
}

// ---------- the hard guard ----------

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '.', '(local)']);

export function isLocalSqlHost(hostToken: string): boolean {
  const host = hostToken.trim().toLowerCase().replace(/^tcp:/, '').split('\\')[0].replace(/,\d+$/, '').replace(/:\d+$/, '');
  return LOCAL_HOSTS.has(host);
}

function stringsIn(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) stringsIn(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) stringsIn(v, out);
  return out;
}

/**
 * Refuses to start when anything configured points at the legacy host / MembersV2 (the same check the
 * database steps use) or at a SQL host that is not this machine. Checks the settings and the process env.
 */
export function assertLocalRunTargets(settings: Record<string, unknown>, env: NodeJS.ProcessEnv): void {
  const refuse = (what: string): never => {
    throw new CliError(`Refusing to start: ${what} points at the legacy database. A local run only connects to the local dev database.`);
  };
  for (const text of stringsIn(settings)) {
    try {
      assertChangeTargetIsNotLegacy(text);
    } catch {
      refuse('the settings');
    }
  }
  for (const [key, value] of Object.entries(env)) {
    if (!value) continue;
    try {
      assertChangeTargetIsNotLegacy(value);
    } catch {
      refuse(`environment variable ${key}`);
    }
  }
  const db = settings.database as { url?: string } | undefined;
  const urlHost = typeof db?.url === 'string' ? db.url.replace(/^sqlserver:\/\//, '').split(';')[0] : '';
  const sources = Array.isArray(settings.dataSources) ? (settings.dataSources as { host?: string }[]) : [];
  for (const host of [urlHost, ...sources.map((s) => String(s.host ?? ''))]) {
    if (host && !isLocalSqlHost(host)) throw new CliError(`Refusing to start: SQL host "${host}" is not this machine. A local run only connects to the local dev database.`);
  }
}

// ---------- environment of the process ----------

/** Variables of the parent that could send anything out or point at another database: removed for the run. */
const STRIPPED_ENV = ['SMS_GATEWAY_URL', 'MESSAGING_FIREBASE_CREDENTIALS_PATH', 'VERTICAL_SETTINGS_PATH', 'APPENDO_BUILD_PROFILE', 'APPENDO_CLONE_SQL_PASSWORD', 'PGPASSWORD'];

export function localRunEnv(base: NodeJS.ProcessEnv, o: { productId: string; port: number; settingsFile: string; sqlPassword: string }): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const key of Object.keys(env)) if (/^LEGACY_SQL_/i.test(key) || STRIPPED_ENV.includes(key)) delete env[key];
  return {
    ...env,
    NODE_ENV: 'production',
    PORT: String(o.port),
    APPENDO_SETTINGS_PATH: o.settingsFile,
    APPENDO_PRODUCT: o.productId,
    APPENDO_INSTANCE: `${o.productId}-run-local`,
    APPENDO_CONNECTION_ROLE: 'run-local',
    APPENDO_DEPLOY_COPY_ONLY: '1',
    // The dev database keeps development JWT secrets; production mode refuses them unless this local-only opt-in is set.
    APPENDO_LOCAL_PROD_PUBLISH: '1',
    APPENDO_BACKGROUND_WORKERS: '0',
    SMS_ENABLED: '0',
    // Push and the HTTP message channels (Settings, Messaging channels) only log; nothing goes out.
    APPENDO_OUTBOUND_MESSAGES: '0',
    [SQL_PASSWORD_ENV]: o.sqlPassword,
  };
}

/** The sa password: the process env first, then (Windows) the User env var. The value never leaves this function except into the child env. */
export function readSqlPassword(env: NodeJS.ProcessEnv = process.env, readUserEnv: (name: string) => string = readWindowsUserEnv): string {
  const value = (env[SQL_PASSWORD_ENV] ?? '').trim() || readUserEnv(SQL_PASSWORD_ENV).trim();
  if (!value) throw new CliError(`${SQL_PASSWORD_ENV} is not set. Set it as a User environment variable (the sa password of the local SQL Server); it is never written to a file.`);
  return value;
}

function readWindowsUserEnv(name: string): string {
  if (process.platform !== 'win32') return '';
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `[Environment]::GetEnvironmentVariable('${name}','User')`], { encoding: 'utf8' });
  return r.status === 0 ? (r.stdout ?? '') : '';
}

// ---------- port ----------

export type PortDeps = { isFree?: (port: number) => Promise<boolean>; registryPorts?: number[] };

const reservedPort = (port: number) =>
  (port >= APP_PORT_BASE && port < APP_PORT_BASE + SLOT_COUNT) || (port >= HMR_PORT_BASE && port < HMR_PORT_BASE + SLOT_COUNT) || port === 3000 || port === 3001;

/** A free port of our own range (never a dev chat slot, its HMR port or a server slot). An explicit port is checked, not guessed. */
export async function chooseLocalPort(wanted: number | undefined, deps: PortDeps = {}): Promise<number> {
  const free = deps.isFree ?? ((p: number) => isPortFree(p));
  const taken = new Set(deps.registryPorts ?? []);
  if (wanted !== undefined) {
    if (!Number.isInteger(wanted) || wanted < 1 || wanted > 65535) throw new CliError(`Bad port ${wanted}.`);
    if (reservedPort(wanted) || taken.has(wanted)) throw new CliError(`Port ${wanted} belongs to the dev server slots or a server slot. Pick another (${LOCAL_PORT_FROM}-${LOCAL_PORT_TO}).`);
    if (wanted < 1024) throw new CliError(`Port ${wanted} is a system port. Pick another (${LOCAL_PORT_FROM}-${LOCAL_PORT_TO}).`);
    if (!(await free(wanted))) throw new CliError(`Port ${wanted} is busy.`);
    return wanted;
  }
  for (let port = LOCAL_PORT_FROM; port <= LOCAL_PORT_TO; port += 1) {
    if (!taken.has(port) && (await free(port))) return port;
  }
  throw new CliError(`No free port in ${LOCAL_PORT_FROM}-${LOCAL_PORT_TO}.`);
}

export function registryPortsOf(env: NodeJS.ProcessEnv = process.env): number[] {
  return readRegistry(registryPath(env)).instances.flatMap((e) => [e.port, e.hmrPort]);
}

// ---------- prepare the extracted release like a server slot ----------

export type PrepareDeps = {
  /** Installs production dependencies into `dir` (which holds package.json + package-lock.json). */
  installModules?: (dir: string, log: (s: string) => void) => void;
  log?: (s: string) => void;
};

function npmCi(dir: string, log: (s: string) => void): void {
  log('installing production dependencies (npm ci --omit=dev; cached per lock file)');
  const r = spawnSync('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts', '--legacy-peer-deps'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new CliError(`npm ci failed in ${dir}:\n${`${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-15).join('\n')}`);
}

const dirLink = (target: string, link: string) => {
  fs.rmSync(link, { recursive: true, force: true });
  fs.symlinkSync(target, link, 'junction');
};

/** Merge an installed-state file the way the server does (only the fields a new release owns). */
function mergeInstallState(incomingFile: string, currentFile: string): void {
  const incoming = JSON.parse(fs.readFileSync(incomingFile, 'utf8')) as Record<string, unknown>;
  const current = JSON.parse(fs.readFileSync(currentFile, 'utf8')) as Record<string, unknown>;
  if (typeof incoming.activeVersion === 'string' && incoming.activeVersion) current.activeVersion = incoming.activeVersion;
  current.status = 'installed';
  if (current.enabled === undefined) current.enabled = true;
  current.updatedAt = incoming.updatedAt || new Date().toISOString();
  fs.writeFileSync(currentFile, `${JSON.stringify(current, null, 2)}\n`);
}

/**
 * What the server's app step does to a new slot, on this machine: the artifact file next to the app,
 * workspace files from the release, the precompiled package UI, links, and node_modules.
 * Runs once per extracted release; later starts only rewrite settings.
 */
export function prepareApp(releaseDir: string, product: ProductFile, folder: string, env: NodeJS.ProcessEnv, deps: PrepareDeps = {}): string {
  const log = deps.log ?? (() => undefined);
  const appDir = path.join(releaseDir, 'app');
  if (!fs.existsSync(path.join(appDir, 'dist', 'server.cjs'))) throw new CliError(`${appDir} has no dist/server.cjs: not a built app.`);
  fs.copyFileSync(path.join(releaseDir, 'appendo-artifact.json'), path.join(appDir, 'appendo-artifact.json'));
  const done = path.join(folder, '.prepared');
  if (!fs.existsSync(done)) {
    const sync = path.join(releaseDir, 'workspace-sync');
    if (fs.existsSync(sync)) {
      const ws = path.join(appDir, 'workspace');
      fs.mkdirSync(ws, { recursive: true });
      const dirsFile = path.join(sync, '.appendo-dirs');
      if (fs.existsSync(dirsFile)) {
        for (const d of fs.readFileSync(dirsFile, 'utf8').split(/\r?\n/)) if (d && !d.includes('..')) fs.mkdirSync(path.join(ws, d), { recursive: true });
      }
      fs.cpSync(sync, ws, { recursive: true, filter: (src) => path.basename(src) !== '.appendo-dirs' });
      log('workspace files from the release copied into app/workspace');
    }
    const overlay = product.packageOverlay;
    if (overlay) {
      const from = path.join(appDir, overlay.dir);
      const into = path.join(appDir, overlay.into);
      if (fs.existsSync(path.join(from, 'runtimes'))) {
        fs.mkdirSync(path.join(into, 'runtimes'), { recursive: true });
        fs.mkdirSync(path.join(into, 'installed'), { recursive: true });
        fs.cpSync(path.join(from, 'runtimes'), path.join(into, 'runtimes'), { recursive: true });
        const installed = path.join(from, 'installed');
        for (const name of fs.existsSync(installed) ? fs.readdirSync(installed) : []) {
          if (!name.endsWith('.install-state.json')) continue;
          const dest = path.join(into, 'installed', name);
          if (fs.existsSync(dest)) mergeInstallState(path.join(installed, name), dest);
          else fs.copyFileSync(path.join(installed, name), dest);
        }
        log(`precompiled package UI copied into ${overlay.into}`);
      }
    }
    for (const link of product.server?.links ?? []) {
      const at = path.join(appDir, link.path);
      const target = path.join(appDir, link.target);
      if (link.path.includes('..') || link.target.includes('..')) throw new CliError(`bad link ${link.path}`);
      if (!fs.existsSync(target)) {
        if (link.ifExists) continue;
        throw new CliError(`link ${link.path} -> ${link.target}: the target is missing in the release.`);
      }
      if (fs.existsSync(at) && fs.statSync(at).isDirectory() && fs.statSync(target).isDirectory() && !fs.lstatSync(at).isSymbolicLink()) {
        fs.cpSync(at, target, { recursive: true, force: false });
      }
      if (fs.statSync(target).isDirectory()) dirLink(target, at);
      else {
        fs.rmSync(at, { recursive: true, force: true });
        fs.copyFileSync(target, at);
      }
    }
    fs.writeFileSync(done, `${new Date().toISOString()}\n`);
  }
  fs.writeFileSync(path.join(appDir, '.appendo-workers-disabled'), 'run-local\n');
  const lock = path.join(appDir, 'package-lock.json');
  if (fs.existsSync(lock) && !fs.existsSync(path.join(appDir, 'node_modules'))) {
    const key = crypto.createHash('sha256').update(fs.readFileSync(lock)).digest('hex').slice(0, 16);
    const cache = path.join(localRoot(env), 'modules', key);
    if (!fs.existsSync(path.join(cache, '.complete'))) {
      fs.rmSync(cache, { recursive: true, force: true });
      fs.mkdirSync(cache, { recursive: true });
      fs.copyFileSync(path.join(appDir, 'package.json'), path.join(cache, 'package.json'));
      fs.copyFileSync(lock, path.join(cache, 'package-lock.json'));
      (deps.installModules ?? npmCi)(cache, log);
      fs.writeFileSync(path.join(cache, '.complete'), `${key}\n`);
    }
    dirLink(path.join(cache, 'node_modules'), path.join(appDir, 'node_modules'));
  }
  return appDir;
}

// ---------- start, wait, check ----------

export type HttpGet = (url: string, timeoutMs: number) => Promise<{ status: number; body: string }>;

export const httpGet: HttpGet = (url, timeoutMs) =>
  new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { if (body.length < 200_000) body += c; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitReady(o: { port: number; pid: number; timeoutSec: number; get?: HttpGet; alive?: (pid: number) => boolean; pollMs?: number }): Promise<void> {
  const get = o.get ?? httpGet;
  const alive = o.alive ?? isPidAlive;
  const deadline = Date.now() + o.timeoutSec * 1000;
  while (Date.now() < deadline) {
    if (!alive(o.pid)) throw new CliError('The app process exited before it was ready.');
    try {
      const r = await get(`http://127.0.0.1:${o.port}/api/ready`, 3000);
      if (r.status === 200 && /"status"\s*:\s*"ready"/.test(r.body)) return;
    } catch {
      // not listening yet
    }
    await sleep(o.pollMs ?? 2000);
  }
  throw new CliError(`/api/ready did not say ready on :${o.port} within ${o.timeoutSec}s.`);
}

/** Key pages must answer 200; /api/about must show the released version. Returns one line per page. */
export async function checkPages(port: number, version: string, get: HttpGet = httpGet): Promise<string[]> {
  const lines: string[] = [];
  for (const page of KEY_PAGES) {
    const r = await get(`http://127.0.0.1:${port}${page}`, 15_000).catch((e: Error) => ({ status: 0, body: e.message }));
    if (r.status !== 200) throw new CliError(`${page} answered ${r.status || 'nothing'} (expected 200).`);
    if (page === '/api/about') {
      let got = '';
      try {
        got = String((JSON.parse(r.body) as { version?: string }).version ?? '');
      } catch {
        got = '';
      }
      if (got !== version) throw new CliError(`/api/about says version "${got}", expected "${version}".`);
    }
    lines.push(`200 ${page}`);
  }
  return lines;
}

export function tailOf(file: string, lines = 15): string {
  try {
    return fs.readFileSync(file, 'utf8').trimEnd().split(/\r?\n/).slice(-lines).join('\n');
  } catch {
    return '';
  }
}

// ---------- run / stop ----------

export type RunOptions = {
  product: ProductFile;
  archive: ArchiveInfo;
  env?: NodeJS.ProcessEnv;
  log?: (s: string) => void;
  port?: number;
  sqlHost?: string;
  database?: string;
  timeoutSec?: number;
  /** Test seams. */
  readPassword?: () => string;
  prepare?: PrepareDeps;
  get?: HttpGet;
  commandLine?: (pid: number) => string;
  kill?: (pid: number) => void;
  isFree?: (port: number) => Promise<boolean>;
};

export async function runRelease(o: RunOptions): Promise<number> {
  const env = o.env ?? process.env;
  const log = o.log ?? ((s: string) => console.log(s));
  const productId = o.product.id;
  const sqlHost = o.sqlHost ?? LOCAL_SQL_HOST;
  const database = o.database ?? LOCAL_DATABASE;

  const earlier = readJsonFile<LocalRunRecord | null>(runRecordFile(productId, env), null);
  if (earlier && isPidAlive(earlier.pid)) {
    log(`A local ${productId} ${earlier.version} is still running (pid ${earlier.pid}); stopping it first.`);
    await stopRelease(productId, { env, log, commandLine: o.commandLine, kill: o.kill });
  }
  fs.rmSync(runRecordFile(productId, env), { force: true });

  const folder = path.join(localRoot(env), `${productId}-${o.archive.version}-${o.archive.hash12}`);
  fs.mkdirSync(folder, { recursive: true });
  const releaseDir = extractArchive(o.archive, folder, env, log);
  const port = await chooseLocalPort(o.port, { registryPorts: registryPortsOf(env), isFree: o.isFree });
  const appDir = prepareApp(releaseDir, o.product, folder, env, { ...o.prepare, log });
  const settingsFile = path.join(appDir, 'settings.json');
  const settings = writeLocalSettings(settingsFile, { productId, port, sqlHost, database });
  const childEnv = localRunEnv(env, { productId, port, settingsFile, sqlPassword: (o.readPassword ?? (() => readSqlPassword(env)))() });
  assertLocalRunTargets(settings, childEnv);

  const logFile = path.join(folder, 'run.log');
  const out = fs.openSync(logFile, 'a');
  let child: ChildProcess;
  try {
    child = spawn(process.execPath, ['-r', GUARD_FILE, path.join('dist', 'server.cjs')], { cwd: appDir, env: childEnv, detached: true, stdio: ['ignore', out, out], windowsHide: true });
  } finally {
    fs.closeSync(out);
  }
  child.unref();
  const pid = child.pid;
  if (!pid) throw new CliError('The app process did not start.');
  const record: LocalRunRecord = {
    product: productId, version: o.archive.version, hash: o.archive.hash12, pid, port, url: `http://localhost:${port}`,
    folder, appDir, log: logFile, database, sqlHost, startedAt: new Date().toISOString(),
  };
  writeJsonFile(runRecordFile(productId, env), record);
  log(`started ${productId} ${record.version} (pid ${pid}) on port ${port}; waiting for /api/ready`);
  try {
    await waitReady({ port, pid, timeoutSec: o.timeoutSec ?? 300, get: o.get });
    for (const line of await checkPages(port, record.version, o.get)) log(`  ${line}`);
  } catch (error) {
    const tail = tailOf(logFile);
    await stopProcess(record);
    fs.rmSync(runRecordFile(productId, env), { force: true });
    throw new CliError(`${(error as Error).message}\nThe local run was stopped. Log: ${logFile}${tail ? `\n${tail}` : ''}`);
  }
  log(`\n${productId} ${record.version} runs locally: ${record.url}`);
  log(`  database: ${database} on ${sqlHost} (the dev database; startup ensure/install steps may write to it)`);
  log('  background jobs, scheduler, SMS, push and email are off');
  log(`  log: ${logFile}`);
  log(`  stop: npm run appendo -- stop-release ${productId}`);
  return 0;
}

// ---------- stop (only the recorded process) ----------

export const commandLineOf = (pid: number): string => {
  if (process.platform === 'win32') {
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Math.trunc(pid)}").CommandLine`], { encoding: 'utf8' });
    return r.status === 0 ? (r.stdout ?? '').trim() : '';
  }
  const r = spawnSync('ps', ['-o', 'args=', '-p', String(Math.trunc(pid))], { encoding: 'utf8' });
  return r.status === 0 ? (r.stdout ?? '').trim() : '';
};

const sameText = (a: string, b: string) => a.replace(/\\/g, '/').toLowerCase().includes(b.replace(/\\/g, '/').toLowerCase());

/** Kill the recorded process and its children, nothing else. */
export async function stopProcess(record: LocalRunRecord, kill?: (pid: number) => void): Promise<void> {
  const doKill = kill ?? ((pid: number) => {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8' });
    else process.kill(pid, 'SIGTERM');
  });
  doKill(record.pid);
  for (let i = 0; i < 20 && isPidAlive(record.pid); i += 1) await sleep(250);
}

export async function stopRelease(productId: string, o: { env?: NodeJS.ProcessEnv; log?: (s: string) => void; commandLine?: (pid: number) => string; kill?: (pid: number) => void } = {}): Promise<number> {
  const env = o.env ?? process.env;
  const log = o.log ?? ((s: string) => console.log(s));
  const file = runRecordFile(productId, env);
  const record = readJsonFile<LocalRunRecord | null>(file, null);
  if (!record) {
    log(`No local ${productId} run is recorded.`);
    return 0;
  }
  if (!isPidAlive(record.pid)) {
    fs.rmSync(file, { force: true });
    log(`The local ${productId} ${record.version} (pid ${record.pid}) is not running any more; record removed.`);
    return 0;
  }
  const line = (o.commandLine ?? commandLineOf)(record.pid);
  // Our own launch line: node -r <no-legacy-guard.cjs> dist/server.cjs. Anything else with that pid is not ours.
  if (!(sameText(line, path.basename(GUARD_FILE)) && sameText(line, 'server.cjs'))) {
    fs.rmSync(file, { force: true });
    log(`pid ${record.pid} is no longer the app this tool started (it is "${line.slice(0, 80)}"); nothing was killed. Record removed.`);
    return 1;
  }
  await stopProcess(record, o.kill);
  fs.rmSync(file, { force: true });
  log(`stopped local ${productId} ${record.version} (pid ${record.pid}, port ${record.port}).`);
  return 0;
}