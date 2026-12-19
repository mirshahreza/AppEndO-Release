import fs from 'node:fs';
import path from 'node:path';
import {
  assertChangeTargetIsNotLegacy,
  pendingNumberedChanges,
  readNumberedChanges,
  type AppliedNumberedChange,
  type NumberedChange,
} from './numberedChanges';

const LEDGER_SQL = `
IF OBJECT_ID(N'dbo.appendo_numbered_changes', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.appendo_numbered_changes (
    change_id NVARCHAR(16) NOT NULL CONSTRAINT PK_appendo_numbered_changes PRIMARY KEY,
    checksum CHAR(64) NOT NULL,
    applied_at DATETIME2 NOT NULL CONSTRAINT DF_appendo_numbered_changes_applied_at DEFAULT SYSUTCDATETIME()
  );
END
`;

export type ApplyNumberedChangesOptions = {
  changesDir: string;
  /** Connection text or host, checked before any statement runs. Never logged. */
  connectionText: string;
  execute: (sql: string) => Promise<void>;
  readApplied: () => Promise<readonly AppliedNumberedChange[]>;
  /**
   * True when the table (and column, when given) named in a `-- requires:` header exists.
   * When set, a change whose requirement is missing is held back: not run and not recorded,
   * and every later change waits too, so the order stays the same.
   */
  hasRequirement?: (requirement: NumberedChangeRequirement) => Promise<boolean>;
};

export type NumberedChangeRequirement = { table: string; column?: string };

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Reads `-- requires: dbo.table, dbo.table.column` header lines.
 * A name without a schema means dbo.
 */
export function readChangeRequirements(sql: string): NumberedChangeRequirement[] {
  const out: NumberedChangeRequirement[] = [];
  for (const line of sql.split(/\r?\n/)) {
    const match = /^\s*--\s*requires:\s*(.+)$/i.exec(line);
    if (!match) continue;
    for (const raw of match[1].split(',').map((part) => part.trim()).filter(Boolean)) {
      const parts = raw.split('.');
      if (parts.some((part) => !IDENT.test(part)) || parts.length > 3) {
        throw new Error(`Bad requires entry "${raw}"`);
      }
      const [schema, table, column] = parts.length === 1 ? ['dbo', parts[0]] : parts.length === 2 && parts[0].toLowerCase() !== 'dbo'
        ? ['dbo', parts[0], parts[1]]
        : parts;
      out.push(column ? { table: `${schema}.${table}`, column } : { table: `${schema}.${table}` });
    }
  }
  return out;
}

/** SQL Server check text for one requirement; identifiers are validated by readChangeRequirements. */
export function requirementCheckSql(requirement: NumberedChangeRequirement): string {
  const names = [...requirement.table.split('.'), ...(requirement.column ? [requirement.column] : [])];
  if (names.some((name) => !IDENT.test(name))) throw new Error('Bad requirement name');
  return requirement.column
    ? `SELECT CASE WHEN COL_LENGTH(N'${requirement.table}', N'${requirement.column}') IS NULL THEN 0 ELSE 1 END AS ok`
    : `SELECT CASE WHEN OBJECT_ID(N'${requirement.table}', N'U') IS NULL THEN 0 ELSE 1 END AS ok`;
}

function recordSql(change: NumberedChange): string {
  if (!/^\d+$/.test(change.id) || !/^[0-9a-f]{64}$/.test(change.checksum)) {
    throw new Error(`Refusing to record an unexpected change id or checksum for ${change.fileName}`);
  }
  return `
IF EXISTS (SELECT 1 FROM dbo.appendo_numbered_changes WHERE change_id = N'${change.id}')
  UPDATE dbo.appendo_numbered_changes
    SET checksum = '${change.checksum}', applied_at = SYSUTCDATETIME()
    WHERE change_id = N'${change.id}';
ELSE
  INSERT INTO dbo.appendo_numbered_changes (change_id, checksum)
  VALUES (N'${change.id}', '${change.checksum}');
`;
}

/** Apply pending changes/*.sql in order and record each checksum. Does not open a connection itself. */
export async function applyPendingNumberedChanges(
  options: ApplyNumberedChangesOptions,
): Promise<{ applied: NumberedChange[]; heldBack: HeldBackNumberedChange[] }> {
  assertChangeTargetIsNotLegacy(options.connectionText);
  const pending = pendingNumberedChanges(
    readNumberedChanges(options.changesDir),
    await options.readApplied(),
  );
  if (pending.length === 0) return { applied: [], heldBack: [] };
  await options.execute(LEDGER_SQL);
  const applied: NumberedChange[] = [];
  for (let index = 0; index < pending.length; index += 1) {
    const change = pending[index];
    const sql = fs.readFileSync(path.join(options.changesDir, change.fileName), 'utf8');
    if (options.hasRequirement) {
      const missing: NumberedChangeRequirement[] = [];
      for (const requirement of readChangeRequirements(sql)) {
        if (!(await options.hasRequirement(requirement))) missing.push(requirement);
      }
      if (missing.length > 0) {
        const heldBack = pending.slice(index).map((later, offset) => ({
          change: later,
          missing: offset === 0 ? missing : [],
        }));
        return { applied, heldBack };
      }
    }
    await options.execute(sql);
    await options.execute(recordSql(change));
    applied.push(change);
  }
  return { applied, heldBack: [] };
}

export type HeldBackNumberedChange = {
  change: NumberedChange;
  /** Missing requirements; empty for a change waiting behind an earlier held-back one. */
  missing: NumberedChangeRequirement[];
};

export function formatHeldBackNumberedChanges(heldBack: readonly HeldBackNumberedChange[]): string {
  return heldBack
    .map(({ change, missing }) => missing.length > 0
      ? `${change.fileName} (missing ${missing.map((r) => (r.column ? `${r.table}.${r.column}` : r.table)).join(', ')})`
      : `${change.fileName} (waits for the change before it)`)
    .join('; ');
}

export function redactConnectionSecrets(message: string): string {
  return message.replace(/password=[^;\s]*/gi, 'password=***');
}
