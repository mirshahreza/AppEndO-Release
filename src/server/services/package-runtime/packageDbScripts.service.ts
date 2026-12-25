import AdmZip from 'adm-zip';
import { createEdgeDbQueryExecutor } from '../../../core/database/EdgeDbRouter';
import type { PackageManifest } from '../../../core/packages/PackageManifestValidator';
import { isVerticalAppManifest } from '../../../core/packages/PackageManifestValidator';
import { selectDbObjectsForRecordChoice } from '../../../core/packages/packageDbObjectInstallMode';
import { openPackageFiles, PackageFileChangedError, type PackageFiles } from './packageFiles.service';
import {
  PACKAGE_DB_BLOB_FILES_PREFIX,
  dialectFamilyFromDataSourceType,
  expandPackageBlobTokens,
} from '../../../core/packages/packageDbBlobPayload';
import {
  rewriteUnquotedBooleanKeywords,
  splitSqlGoBatches,
  wrapSqlServerIdentityInserts,
  wrapSqlServerInsertIfNotExists,
} from '../../../core/packages/packageDbScriptSql';
import {
  PACKAGE_HID_REWRITE_ENTRY,
  applyHidRewriteMap,
  parsePackageHidRewriteIndex,
  planBaseInfoHidRewrite,
  type PackageHidRewriteIndex,
} from '../../../core/packages/packageSeedHidRewrite';
import { calculateBaseInfoHierarchicalId } from '../../domain/base-info/baseInfoHid';
import {
  hashDbScript,
  readDbScriptLedger,
  recordDbScripts,
  type PackageDbScriptLedgerEntry,
} from '../../domain/package-domain/dbScriptLedgerRepository';
import { SETTINGS_PATH } from '../../config/settingsFile';
import { getDataSourcesFromSettings } from '../../db/dataSourcesStore';

type PluginDbScriptResult =
  | { ok: true; executedScripts: string[] }
  | { ok: false; error: string; details?: string[] };

type PackageDbScriptRecordChoice = {
  includeOptionalRecords?: boolean;
};

function normalizeZipEntryName(entryName: string): string {
  return entryName.replace(/\\/g, '/').replace(/^\.\//, '');
}

function resolveTargetDataSourceId(targetDataSource: string): string {
  const sources = getDataSourcesFromSettings(SETTINGS_PATH);
  if (targetDataSource && targetDataSource !== 'default') {
    const match = sources.find((source) => source.id === targetDataSource);
    if (match) return match.id;
  }
  return sources.find((source) => source.isDefault)?.id || sources[0]?.id || 'default';
}

export function readSqlFromArtifact(
  artifactPath: string,
  scriptPath: string,
): string | null {
  const zip = new AdmZip(artifactPath);
  const normalized = normalizeZipEntryName(scriptPath);
  const entry = zip.getEntries().find((item) => normalizeZipEntryName(item.entryName) === normalized);
  if (!entry || entry.isDirectory) return null;
  return entry.getData().toString('utf8');
}

export function loadBlobsFromArtifact(artifactPath: string): Map<string, Buffer> {
  const zip = new AdmZip(artifactPath);
  const blobs = new Map<string, Buffer>();
  for (const entry of zip.getEntries()) {
    const name = normalizeZipEntryName(entry.entryName);
    if (!name.startsWith(PACKAGE_DB_BLOB_FILES_PREFIX) || entry.isDirectory) continue;
    blobs.set(name, entry.getData());
  }
  return blobs;
}

/** The DB blob files of an installed package (`${PACKAGE_DB_BLOB_FILES_PREFIX}…`), from its runtime folder. */
function loadPackageBlobs(files: PackageFiles): Map<string, Buffer> {
  const blobs = new Map<string, Buffer>();
  for (const name of files.list()) {
    if (!name.startsWith(PACKAGE_DB_BLOB_FILES_PREFIX)) continue;
    const data = files.readCheckedBuffer(name);
    if (data) blobs.set(name, data);
  }
  return blobs;
}

/** Why the package's scripts may not run at all: one of their files was changed. Asked before the first one runs. */
function findChangedDbFile(files: PackageFiles, scripts: readonly string[]): string | null {
  try {
    [...scripts, PACKAGE_HID_REWRITE_ENTRY, ...files.list().filter((name) => name.startsWith(PACKAGE_DB_BLOB_FILES_PREFIX))]
      .forEach((name) => files.readCheckedBuffer(name));
    return null;
  } catch (error: unknown) {
    if (error instanceof PackageFileChangedError) return error.message;
    throw error;
  }
}

function loadHidRewriteIndex(files: PackageFiles): PackageHidRewriteIndex | null {
  const raw = files.readCheckedText(PACKAGE_HID_REWRITE_ENTRY);
  if (!raw?.trim()) return null;
  try {
    return parsePackageHidRewriteIndex(raw);
  } catch {
    return null;
  }
}

function quoteIdentifier(sourceType: string, name: string): string {
  if (sourceType === 'MySQL') return `\`${name}\``;
  if (sourceType === 'SQL Server') return `[${name}]`;
  return `"${name}"`;
}

async function planHidMapForDestination(
  hidIndex: PackageHidRewriteIndex | null,
  dataSourceId: string,
): Promise<Record<string, string>> {
  if (!hidIndex?.rows.length) return {};
  const sources = getDataSourcesFromSettings(SETTINGS_PATH);
  const source = sources.find((item) => item.id === dataSourceId)
    ?? sources.find((item) => item.isDefault);
  const sourceType = source?.type ?? 'PostgreSQL';
  const execute = createEdgeDbQueryExecutor({
    getDataSources: () => sources,
  });
  try {
    const quotedTable = quoteIdentifier(sourceType, 'base_info');
    const quotedId = quoteIdentifier(sourceType, 'id');
    const quotedTitle = quoteIdentifier(sourceType, 'title');
    const result = await execute(
      `SELECT ${quotedId} AS id, ${quotedTitle} AS title FROM ${quotedTable}`,
      [],
      { dataSourceId },
    );
    const existingById = new Map<string, string>();
    for (const row of result.data) {
      if (!row || typeof row !== 'object') continue;
      const record = row as Record<string, unknown>;
      const id = String(record.id ?? '').trim();
      if (!id) continue;
      existingById.set(id, String(record.title ?? '').trim());
    }
    const taken = new Set(existingById.keys());
    return planBaseInfoHidRewrite(hidIndex.rows, existingById, async (parentId) => {
      const id = await calculateBaseInfoHierarchicalId({
        parentId,
        idExists: async (candidate) => taken.has(candidate),
      });
      taken.add(id);
      return id;
    });
  } catch {
    return {};
  }
}

function dialectForDataSource(dataSourceId: string) {
  const sources = getDataSourcesFromSettings(SETTINGS_PATH);
  const source = sources.find((item) => item.id === dataSourceId)
    ?? sources.find((item) => item.isDefault);
  return dialectFamilyFromDataSourceType(source?.type ?? '');
}

export function expandPackageDbScriptSql(
  sql: string,
  blobs: ReadonlyMap<string, Buffer>,
  dialect: ReturnType<typeof dialectFamilyFromDataSourceType>,
  hidMap: Record<string, string> = {},
): string {
  const expanded = expandPackageBlobTokens(sql.trim(), blobs, dialect);
  return applyHidRewriteMap(expanded, hidMap);
}

async function listSqlServerIdentityTables(
  execute: ReturnType<typeof createEdgeDbQueryExecutor>,
  dataSourceId: string,
): Promise<Set<string>> {
  try {
    const result = await execute<{ table_name: string }>(
      'SELECT OBJECT_NAME(object_id) AS table_name FROM sys.identity_columns',
      [],
      { dataSourceId },
    );
    return new Set(
      result.data
        .map((row) => String(row.table_name ?? '').trim())
        .filter(Boolean),
    );
  } catch {
    return new Set();
  }
}

function collectSqlFailureLines(error: unknown): string[] {
  const lines: string[] = [];
  const seen = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== 'string') return;
    for (const part of value.split(/\r?\n/)) {
      const trimmed = part.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      lines.push(trimmed);
    }
  };

  const walk = (value: unknown, depth: number) => {
    if (!value || depth > 5) return;
    if (value instanceof Error) {
      add(value.message);
      walk((value as Error & { cause?: unknown }).cause, depth + 1);
      walk((value as { originalError?: unknown }).originalError, depth + 1);
      const preceding = (value as { precedingErrors?: unknown }).precedingErrors;
      if (Array.isArray(preceding)) {
        for (const item of preceding) walk(item, depth + 1);
      }
      return;
    }
    if (typeof value !== 'object') {
      add(value);
      return;
    }
    const record = value as Record<string, unknown>;
    add(record.message);
    if (typeof record.number === 'number' && typeof record.lineNumber === 'number') {
      add(`SQL ${record.number} at line ${record.lineNumber}`);
    } else if (typeof record.number === 'number') {
      add(`SQL error ${record.number}`);
    } else if (typeof record.lineNumber === 'number') {
      add(`Line ${record.lineNumber}`);
    }
    walk(record.info, depth + 1);
    walk(record.cause, depth + 1);
    walk(record.originalError, depth + 1);
  };

  walk(error, 0);
  return lines.length > 0 ? lines : ['SQL execution failed.'];
}

async function executeSqlScript(
  sql: string,
  dataSourceId: string,
  blobs: ReadonlyMap<string, Buffer>,
  hidMap: Record<string, string>,
): Promise<void> {
  const trimmed = sql.trim();
  if (!trimmed) return;

  const dialect = dialectForDataSource(dataSourceId);
  const expanded = rewriteUnquotedBooleanKeywords(
    expandPackageDbScriptSql(trimmed, blobs, dialect, hidMap),
    dialect,
  );
  const execute = createEdgeDbQueryExecutor({
    getDataSources: () => getDataSourcesFromSettings(SETTINGS_PATH),
  });

  for (const batch of splitSqlGoBatches(expanded)) {
    let toRun = batch;
    if (dialect === 'sqlserver') {
      toRun = wrapSqlServerInsertIfNotExists(batch);
      const identityTables = await listSqlServerIdentityTables(execute, dataSourceId);
      toRun = wrapSqlServerIdentityInserts(toRun, identityTables);
    }
    await execute(toRun, [], { dataSourceId });
  }
}

type PackageDbScriptStep = { script: string; dataSourceId: string; rerunnable: boolean; label: 'Install' | 'Seed' };

function listInstallSteps(
  manifest: PackageManifest,
  dataSourceId: string,
  includeOptionalRecords: boolean,
): PackageDbScriptStep[] {
  return selectDbObjectsForRecordChoice(manifest.capabilities.db_objects, includeOptionalRecords).flatMap((obj) => {
    const common = {
      dataSourceId: obj.targetDataSource?.trim() || dataSourceId,
      rerunnable: obj.rerunnable === true,
    };
    return [
      { ...common, script: obj.installScript, label: 'Install' as const },
      ...(obj.seedScript ? [{ ...common, script: obj.seedScript, label: 'Seed' as const }] : []),
    ];
  });
}

/**
 * Records this version's scripts as already in the database, without running them. Marked `assumed`,
 * so a script the package calls rerunnable still runs at the next update.
 */
export function assumePackageDbScripts(
  packageId: string,
  version: string,
  manifest: PackageManifest,
  targetDataSource: string,
  recordChoice: PackageDbScriptRecordChoice = {},
): void {
  const steps = listInstallSteps(
    manifest,
    resolveTargetDataSourceId(targetDataSource),
    recordChoice.includeOptionalRecords !== false,
  );
  if (steps.length === 0) return;
  const packageFiles = openPackageFiles(packageId, version);
  recordDbScripts(packageId, steps.flatMap(({ script, dataSourceId }) => {
    const sql = packageFiles?.readText(script);
    return sql ? [{ dataSourceId, script, sha256: hashDbScript(sql), assumed: true as const }] : [];
  }));
}

/**
 * `run`: not in this database yet. `done`: it is. `changed`: the database has an earlier text of the
 * script, and the package does not say it is safe to run again.
 */
function planUpdateStep(
  step: PackageDbScriptStep,
  sha256: string,
  ledger: readonly PackageDbScriptLedgerEntry[],
): 'run' | 'done' | 'changed' {
  const known = ledger.find((entry) => entry.script === step.script && entry.dataSourceId === step.dataSourceId);
  if (!known) return 'run';
  if (known.sha256 === sha256 && !(known.assumed && step.rerunnable)) return 'done';
  return step.rerunnable ? 'run' : 'changed';
}

/**
 * Runs the package's install and seed scripts and records each one that ran. In `update` mode only the
 * scripts this database does not have run; `changedScripts` names the ones left out although their
 * text changed.
 */
export async function runPackageInstallDbScripts(
  packageId: string,
  version: string,
  manifest: PackageManifest,
  targetDataSource: string,
  recordChoice: PackageDbScriptRecordChoice & { mode?: 'install' | 'update' } = {},
): Promise<PluginDbScriptResult & { changedScripts?: string[] }> {
  const dataSourceId = resolveTargetDataSourceId(targetDataSource);
  const steps = listInstallSteps(manifest, dataSourceId, recordChoice.includeOptionalRecords !== false);
  if (steps.length === 0) {
    return { ok: true, executedScripts: [] };
  }

  const packageFiles = openPackageFiles(packageId, version);
  if (!packageFiles) {
    return { ok: false, error: `Artifact for package "${packageId}"@${version} was not found.` };
  }

  const changedFile = findChangedDbFile(packageFiles, steps.map((step) => step.script));
  if (changedFile) return { ok: false, error: changedFile };

  const ledger = recordChoice.mode === 'update' ? readDbScriptLedger(packageId) ?? [] : [];
  const blobs = loadPackageBlobs(packageFiles);
  const hidMap = await planHidMapForDestination(loadHidRewriteIndex(packageFiles), dataSourceId);
  const executedScripts: string[] = [];
  const changedScripts: string[] = [];
  const details: string[] = [];

  for (const step of steps) {
    const sql = packageFiles.readCheckedText(step.script);
    if (!sql) {
      details.push(`${step.label} script "${step.script}" is missing from artifact.`);
      break;
    }

    const sha256 = hashDbScript(sql);
    const plan = planUpdateStep(step, sha256, ledger);
    if (plan === 'changed') changedScripts.push(step.script);
    if (plan !== 'run') continue;

    try {
      await executeSqlScript(sql, step.dataSourceId, blobs, hidMap);
      executedScripts.push(step.script);
      recordDbScripts(packageId, [{ dataSourceId: step.dataSourceId, script: step.script, sha256 }]);
    } catch (error: unknown) {
      details.push(`${step.label} script "${step.script}" failed.`);
      details.push(...collectSqlFailureLines(error));
      break;
    }
  }

  if (details.length > 0) {
    console.error(`[package-db] One or more package database scripts failed.\n${details.join('\n')}`);
    return {
      ok: false,
      error: 'One or more package database scripts failed.',
      details,
    };
  }

  return { ok: true, executedScripts, ...(changedScripts.length > 0 ? { changedScripts } : {}) };
}

export async function runPluginUninstallDbScripts(
  packageId: string,
  version: string,
  manifest: PackageManifest,
  targetDataSource: string,
  recordChoice: PackageDbScriptRecordChoice = {},
): Promise<PluginDbScriptResult> {
  const dbObjects = [...selectDbObjectsForRecordChoice(
    manifest.capabilities.db_objects,
    recordChoice.includeOptionalRecords !== false,
  )].reverse();
  if (dbObjects.length === 0) {
    return { ok: true, executedScripts: [] };
  }

  const packageFiles = openPackageFiles(packageId, version);
  if (!packageFiles) {
    return { ok: false, error: `Artifact for package "${packageId}"@${version} was not found.` };
  }

  const changedFile = findChangedDbFile(packageFiles, dbObjects.flatMap((item) => (item.uninstallScript ? [item.uninstallScript] : [])));
  if (changedFile) return { ok: false, error: changedFile };

  const dataSourceId = resolveTargetDataSourceId(targetDataSource);
  const blobs = loadPackageBlobs(packageFiles);
  const hidMap = await planHidMapForDestination(loadHidRewriteIndex(packageFiles), dataSourceId);
  const executedScripts: string[] = [];
  const details: string[] = [];

  for (const obj of dbObjects) {
    if (!obj.uninstallScript) continue;
    const objDataSource = obj.targetDataSource?.trim() || dataSourceId;
    const uninstallSql = packageFiles.readCheckedText(obj.uninstallScript);
    if (!uninstallSql) {
      details.push(`Uninstall script "${obj.uninstallScript}" is missing from artifact.`);
      continue;
    }

    try {
      await executeSqlScript(uninstallSql, objDataSource, blobs, hidMap);
      executedScripts.push(obj.uninstallScript);
    } catch (error: unknown) {
      details.push(`Uninstall script "${obj.uninstallScript}" failed.`);
      details.push(...collectSqlFailureLines(error));
    }
  }

  if (details.length > 0) {
    return {
      ok: false,
      error: 'One or more package database uninstall scripts failed.',
      details,
    };
  }

  return { ok: true, executedScripts };
}

function manifestHasDbScripts(manifest: PackageManifest): boolean {
  return manifest.capabilities.db_objects.length > 0;
}

function isVerticalAppDbManifest(manifest: PackageManifest): boolean {
  return isVerticalAppManifest(manifest);
}
