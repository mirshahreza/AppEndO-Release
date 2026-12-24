import fs from 'fs';
import crypto from 'crypto';
import { atomicWriteText, packageDirs } from '../../../core/packages/PackageFileStore';
import { dbScriptLedgerPath } from './storage';

/**
 * Which install/seed scripts of a package are already in which database, so an update runs only the
 * new ones. It outlives the package's files: an update removes and installs the package again.
 */
export type PackageDbScriptLedgerEntry = {
  dataSourceId: string;
  script: string;
  sha256: string;
  /** Taken from the installed version's files, not seen running (installed before the ledger existed). */
  assumed?: true;
  recordedAt: string;
};

type PackageDbScriptLedger = {
  schema: 'package-db-script-ledger';
  schemaVersion: '1.0.0';
  packageId: string;
  entries: PackageDbScriptLedgerEntry[];
};

export const hashDbScript = (sql: string): string => crypto
  .createHash('sha256')
  // Line endings differ between a checkout and a zip; they do not make a different script.
  .update(sql.replace(/\r\n/g, '\n').trim())
  .digest('hex');

/** Null when nothing was ever recorded for the package. */
export function readDbScriptLedger(packageId: string): PackageDbScriptLedgerEntry[] | null {
  const file = dbScriptLedgerPath(packageId);
  if (!fs.existsSync(file)) return null;
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<PackageDbScriptLedger>;
  if (!Array.isArray(parsed.entries)) throw new Error(`The database script record of package "${packageId}" is damaged: ${file}`);
  return parsed.entries;
}

/** Adds the entries; one for the same script and database replaces the earlier one. */
export function recordDbScripts(
  packageId: string,
  entries: ReadonlyArray<Omit<PackageDbScriptLedgerEntry, 'recordedAt'>>,
): void {
  const byKey = new Map(
    (readDbScriptLedger(packageId) ?? []).map((entry) => [`${entry.dataSourceId}\n${entry.script}`, entry]),
  );
  const recordedAt = new Date().toISOString();
  for (const entry of entries) {
    byKey.set(`${entry.dataSourceId}\n${entry.script}`, { ...entry, recordedAt });
  }
  const ledger: PackageDbScriptLedger = {
    schema: 'package-db-script-ledger',
    schemaVersion: '1.0.0',
    packageId,
    entries: [...byKey.values()],
  };
  fs.mkdirSync(packageDirs.installed, { recursive: true });
  atomicWriteText(dbScriptLedgerPath(packageId), JSON.stringify(ledger, null, 2));
}

export function removeDbScriptLedger(packageId: string): void {
  fs.rmSync(dbScriptLedgerPath(packageId), { force: true });
}
