import fs from 'node:fs';
import path from 'node:path';
import { checksumChangeSql } from '../../../scripts/release-cut/numberedChanges';

/**
 * The four needs of the release tool on the official schema standard (`changes/`):
 * 1. numbered, ordered changes (`NNNN_<what>.sql`), applied ones recorded with a checksum;
 * 2. destructive changes carry a `-- contract` header line and run only with `db --contract`;
 * 3. every app build records the minimum change id it needs (per package, from `-- package: <id>`; default platform);
 * 4. seeds are numbered too and live in a fixed place (`seeds/NNNN_<what>.sql`).
 */
export type SchemaStep = {
  id: string;
  fileName: string;
  checksum: string;
  kind: 'change' | 'seed';
  contract: boolean;
  packageId: string;
};

const STEP_FILE = /^(\d{4,})_.+\.sql$/;

export function readSteps(dir: string, kind: SchemaStep['kind']): SchemaStep[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => STEP_FILE.test(f)).sort().map((fileName) => {
    const sql = fs.readFileSync(path.join(dir, fileName), 'utf8');
    const header = sql.split(/\r?\n/).filter((l) => /^\s*--/.test(l));
    const pkg = header.map((l) => /^\s*--\s*package:\s*([a-z][a-z0-9-]*)\s*$/i.exec(l)?.[1]).find(Boolean);
    return {
      id: STEP_FILE.exec(fileName)![1],
      fileName,
      checksum: checksumChangeSql(sql),
      kind,
      contract: header.some((l) => /^\s*--\s*contract\b/i.test(l)),
      packageId: pkg ?? 'platform',
    };
  });
}

/** Rules that stop a build: duplicate ids, a seed marked contract. */
export function validateSteps(steps: readonly SchemaStep[]): string[] {
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const s of steps) {
    const key = `${s.kind}:${s.id}`;
    if (seen.has(key)) problems.push(`${s.kind} number ${s.id} is used twice (${seen.get(key)}, ${s.fileName})`);
    seen.set(key, s.fileName);
    if (s.kind === 'seed' && s.contract) problems.push(`seed ${s.fileName} cannot be a contract step`);
  }
  return problems;
}

/** The app needs, per package, the highest non-contract change id that belongs to it. */
export function minimumChanges(steps: readonly SchemaStep[], packageIds: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of steps) {
    if (s.kind !== 'change' || s.contract) continue;
    if (s.packageId !== 'platform' && !packageIds.includes(s.packageId)) continue;
    if (!out[s.packageId] || s.id > out[s.packageId]) out[s.packageId] = s.id;
  }
  return out;
}

/** Which minimum is not met by the applied ids. Empty = the database is new enough for this app. */
export function missingMinimums(minimum: Record<string, string>, appliedIds: readonly string[]): string[] {
  const applied = new Set(appliedIds);
  return Object.entries(minimum).filter(([, id]) => !applied.has(id)).map(([pkg, id]) => `${pkg} needs change ${id}`);
}

/**
 * The steps an app archive ships: platform steps, steps of the product's own packages, and steps whose
 * package is not in the catalog (kept as they were). A step of another catalog package is left out, so a
 * product without a package never gets that package's tables.
 */
export function stepsForProduct(steps: readonly SchemaStep[], productPackageIds: readonly string[], catalogPackageIds: readonly string[]): SchemaStep[] {
  return steps.filter((s) => s.packageId === 'platform' || productPackageIds.includes(s.packageId) || !catalogPackageIds.includes(s.packageId));
}
