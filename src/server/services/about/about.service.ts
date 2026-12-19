import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { AboutPackage, AboutPayload } from '../../../shared/api/contracts/about/types';

/** Written by `appendo build` into the root of every release archive. */
export const APPENDO_ARTIFACT_FILE = 'appendo-artifact.json';
/** Written by `appendo dev` into the worktree (not in git). */
export const APPENDO_INSTANCE_FILE = path.join('.appendo', 'instance.json');

type ArtifactFile = {
  product?: unknown;
  version?: unknown;
  commit?: unknown;
  packages?: unknown;
};

type InstanceFile = { instance?: unknown; product?: unknown };

const SAFE = /^[A-Za-z0-9._+:/-]{1,128}$/;

const safeString = (value: unknown): string | null =>
  typeof value === 'string' && SAFE.test(value) ? value : null;

const readJson = <T>(file: string): T | null => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
};

const readPackages = (value: unknown): AboutPackage[] => {
  if (!Array.isArray(value)) return [];
  const out: AboutPackage[] = [];
  for (const item of value) {
    const id = safeString((item as { id?: unknown })?.id);
    const version = safeString((item as { version?: unknown })?.version);
    if (id && version) out.push({ id, version });
  }
  return out;
};

const gitHead = (cwd: string): string | null => {
  const child = spawnSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd, encoding: 'utf8', timeout: 3000 });
  return child.status === 0 ? safeString((child.stdout ?? '').trim()) : null;
};

/** The parts of /api/about that come from files and the environment (no database). */
export function readAboutIdentity(
  cwd: string = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): Pick<AboutPayload, 'product' | 'version' | 'commit' | 'instance' | 'source' | 'packages' | 'slot'> {
  const slot = safeString(env.APPENDO_SLOT?.trim().toLowerCase());
  const artifact = readJson<ArtifactFile>(path.join(cwd, APPENDO_ARTIFACT_FILE));
  const instanceFile = readJson<InstanceFile>(path.join(cwd, APPENDO_INSTANCE_FILE));
  const instance = safeString(env.APPENDO_INSTANCE) ?? safeString(instanceFile?.instance);
  if (artifact) {
    return {
      product: safeString(artifact.product),
      version: safeString(artifact.version),
      commit: safeString(artifact.commit),
      instance,
      source: 'release',
      packages: readPackages(artifact.packages),
      slot,
    };
  }
  const product = safeString(env.APPENDO_PRODUCT) ?? safeString(instanceFile?.product);
  let version: string | null = null;
  let packages: AboutPackage[] = [];
  if (product) {
    const productFile = readJson<{ version?: unknown; packages?: unknown }>(
      path.join(cwd, 'products', `${product}.product.json`),
    );
    version = safeString(productFile?.version);
    const ids = Array.isArray(productFile?.packages) ? productFile.packages.filter((id): id is string => typeof id === 'string') : [];
    packages = ids.flatMap((id) => {
      const manifest = readJson<{ version?: unknown }>(path.join(cwd, 'packages', id, 'package.appendo.json'));
      const v = safeString(manifest?.version);
      const safeId = safeString(id);
      return safeId && v ? [{ id: safeId, version: v }] : [];
    });
  }
  return { product, version: version ? `${version}-dev` : null, commit: gitHead(cwd), instance, source: 'dev', packages, slot };
}

export type AboutDatabaseProbe = {
  lastMigration: () => Promise<string | null>;
  workerLockHolder: () => Promise<string | null>;
};

export type AboutWorkers = { leader: boolean; running: boolean };

const withTimeout = async <T>(work: Promise<T>, ms: number, fallback: T): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export async function buildAboutPayload(input: {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  probe?: AboutDatabaseProbe;
  workers?: AboutWorkers;
}): Promise<AboutPayload> {
  const identity = readAboutIdentity(input.cwd, input.env);
  const lastMigration = input.probe ? await withTimeout(input.probe.lastMigration(), 2000, null) : null;
  const holder = input.probe ? await withTimeout(input.probe.workerLockHolder(), 2000, null) : null;
  return {
    ...identity,
    lastMigration: safeString(lastMigration),
    workers: {
      leader: input.workers?.leader ?? false,
      running: input.workers?.running ?? false,
      holder: safeString(holder),
    },
  };
}

type RawQuery = <T>(sql: string) => Promise<T[]>;

/** SQL Server probe. Both queries are read-only; the lock holder needs VIEW SERVER STATE and is null without it. */
export function sqlServerAboutProbe(query: RawQuery): AboutDatabaseProbe {
  return {
    lastMigration: async () => {
      const rows = await query<{ id: string | null }>(
        "SELECT CASE WHEN OBJECT_ID(N'dbo.appendo_numbered_changes', N'U') IS NULL THEN NULL "
        + 'ELSE (SELECT MAX(change_id) FROM dbo.appendo_numbered_changes) END AS id',
      );
      return rows[0]?.id ?? null;
    },
    workerLockHolder: async () => {
      const rows = await query<{ name: string | null }>(
        'SELECT TOP 1 s.program_name AS name FROM sys.dm_tran_locks l '
        + 'JOIN sys.dm_exec_sessions s ON s.session_id = l.request_session_id '
        + "WHERE l.resource_type = 'APPLICATION' AND l.request_mode = 'X' "
        + "AND l.resource_description LIKE '%appendo-background-workers%'",
      );
      return rows[0]?.name ?? null;
    },
  };
}
