import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { CliError, appendoHome, isPidAlive, readJsonFile, slug, writeJsonFile } from './util';

/** Chat slots 0..19: app port 1000+n, Vite HMR 1100+n (`.cursor/rules/dev-port-per-chat.mdc`). */
export const SLOT_COUNT = 20;
export const APP_PORT_BASE = 1000;
export const HMR_PORT_BASE = 1100;

export type InstanceEntry = {
  slot: number;
  port: number;
  hmrPort: number;
  instance: string;
  product: string;
  branch: string;
  worktree: string;
  database: string;
  pid: number | null;
  startedAt: string;
};

export type Registry = {
  /** One entry per chat slot in use on this machine. */
  instances: InstanceEntry[];
  /** Existing databases bound to one instance (e.g. `AppEnd` -> `private-vertical-main`). */
  databases: Record<string, string>;
};

export const registryPath = (env: NodeJS.ProcessEnv = process.env): string => path.join(appendoHome(env), 'instances.json');

export function readRegistry(file: string): Registry {
  const raw = readJsonFile<Partial<Registry>>(file, {});
  return { instances: Array.isArray(raw.instances) ? raw.instances : [], databases: raw.databases ?? {} };
}

export const writeRegistry = (file: string, registry: Registry): void => writeJsonFile(file, registry);

/** The chat slot: `APPENDO_CHAT_SLOT` (0-19), else `PORT` when it is 1000-1019. Never guessed. */
export function resolveChatSlot(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.APPENDO_CHAT_SLOT?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 0 && n < SLOT_COUNT) return n;
    throw new CliError(`APPENDO_CHAT_SLOT must be 0-${SLOT_COUNT - 1}, got "${raw}".`);
  }
  const port = Number(env.PORT);
  if (Number.isInteger(port) && port >= APP_PORT_BASE && port < APP_PORT_BASE + SLOT_COUNT) return port - APP_PORT_BASE;
  throw new CliError('No chat slot. Set APPENDO_CHAT_SLOT=<0-19> (or PORT=1000-1019) for this chat; the tool never picks a port by itself.');
}

export const instanceName = (product: string, branch: string): string => `${slug(product)}-${slug(branch)}`;

/** `appendo_<product>_<branch>`, safe as a SQL Server / Postgres name. */
export const instanceDatabase = (product: string, branch: string): string =>
  `appendo_${slug(product)}_${slug(branch)}`.replace(/-/g, '_').slice(0, 100);

/** True when something already accepts connections on host:port. */
function acceptsConnections(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(500, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function canListen(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, host, () => server.close(() => resolve(true)));
  });
}

/**
 * A port is free only if nothing answers on it and we can bind it. On Windows a bind to
 * 127.0.0.1 succeeds even while another process listens on 0.0.0.0 or ::, so the bind alone
 * would hand out a port that `localhost` still routes to the other process.
 */
export async function isPortFree(port: number, host = '127.0.0.1'): Promise<boolean> {
  if (await acceptsConnections(port, host)) return false;
  if (host === '127.0.0.1' && await acceptsConnections(port, '::1')) return false;
  return canListen(port, host);
}

export type ClaimInput = {
  slot: number;
  product: string;
  branch: string;
  worktree: string;
  /** Use an existing database instead of the per-instance one. */
  database?: string;
  /** Owner allowed taking a database bound to another instance. */
  takeOver?: boolean;
  now?: Date;
};

/**
 * Reserve the chat slot for this worktree and product. Refuses when the slot belongs to another
 * live worktree, or when the database is bound to another instance (unless `takeOver`).
 * Pure apart from the registry object it returns.
 */
export function claimSlot(registry: Registry, input: ClaimInput): { registry: Registry; entry: InstanceEntry } {
  const instance = instanceName(input.product, input.branch);
  const database = input.database?.trim() || instanceDatabase(input.product, input.branch);
  const holder = registry.instances.find((e) => e.slot === input.slot);
  if (holder && path.resolve(holder.worktree) !== path.resolve(input.worktree) && isPidAlive(holder.pid)) {
    throw new CliError(`Chat slot ${input.slot} (port ${APP_PORT_BASE + input.slot}) is in use by ${holder.instance} in ${holder.worktree}.`);
  }
  const otherWithDb = registry.instances.find((e) => e.database.toLowerCase() === database.toLowerCase() && e.slot !== input.slot && e.instance !== instance);
  if (otherWithDb && isPidAlive(otherWithDb.pid)) {
    throw new CliError(`Database ${database} is in use by running instance ${otherWithDb.instance}.`);
  }
  const boundTo = Object.entries(registry.databases).find(([name]) => name.toLowerCase() === database.toLowerCase())?.[1];
  const databases = { ...registry.databases };
  if (boundTo && boundTo !== instance && !input.takeOver) {
    throw new CliError(`Database ${database} belongs to instance ${boundTo}. Ask the owner, then re-run with --take-over.`);
  }
  if (input.database?.trim()) databases[database] = instance;
  const entry: InstanceEntry = {
    slot: input.slot,
    port: APP_PORT_BASE + input.slot,
    hmrPort: HMR_PORT_BASE + input.slot,
    instance,
    product: input.product,
    branch: input.branch,
    worktree: path.resolve(input.worktree),
    database,
    pid: null,
    startedAt: (input.now ?? new Date()).toISOString(),
  };
  const instances = [...registry.instances.filter((e) => e.slot !== input.slot), entry].sort((a, b) => a.slot - b.slot);
  return { registry: { instances, databases }, entry };
}

/** Per-instance settings: the worktree's settings with the control-plane database renamed. */
export function instanceSettings(settings: Record<string, unknown>, database: string): Record<string, unknown> {
  const next = JSON.parse(JSON.stringify(settings)) as Record<string, any>;
  if (next.database && typeof next.database.url === 'string') {
    next.database.url = next.database.url.replace(/(database|initial catalog)=[^;]*/i, `$1=${database}`)
      .replace(/^(postgres(?:ql)?:\/\/[^/]+\/)[^?]*/i, `$1${database}`);
  }
  if (Array.isArray(next.dataSources)) {
    for (const source of next.dataSources) {
      if (source && (source.isDefault === true || source.id === 'default') && typeof source.database === 'string') {
        source.database = database;
      }
    }
  }
  return next;
}

export function writeInstanceFiles(worktree: string, entry: InstanceEntry): { instanceFile: string; settingsFile: string | null } {
  const dir = path.join(worktree, '.appendo');
  fs.mkdirSync(dir, { recursive: true });
  const instanceFile = path.join(dir, 'instance.json');
  writeJsonFile(instanceFile, {
    instance: entry.instance,
    product: entry.product,
    branch: entry.branch,
    slot: entry.slot,
    port: entry.port,
    hmrPort: entry.hmrPort,
    database: entry.database,
  });
  const source = path.join(worktree, 'settings.json');
  if (!fs.existsSync(source)) return { instanceFile, settingsFile: null };
  const settingsFile = path.join(dir, 'settings.json');
  writeJsonFile(settingsFile, instanceSettings(readJsonFile(source, {}), entry.database));
  fs.chmodSync(settingsFile, 0o600);
  return { instanceFile, settingsFile };
}
