/**
 * Reads the schema of a SQL Server database from the system catalog and turns it into
 * (a) a normalized snapshot for comparison and (b) idempotent CREATE statements.
 *
 * Used for step 2 of the schema plan: changes/0000_baseline.sql is generated from a
 * database built by the current install paths, then a fresh database built only from the
 * baseline must produce the same snapshot.
 *
 * Constraint names that SQL Server generated itself (DF__…, PK__…) are left out of both the
 * snapshot and the generated SQL, so two databases built separately still compare equal.
 */

export type ColumnSnapshot = {
  name: string;
  type: string;
  nullable: boolean;
  identity: string | null;
  computed: string | null;
  default: { name: string | null; definition: string } | null;
};

export type IndexSnapshot = {
  name: string | null;
  kind: 'primary-key' | 'unique-constraint' | 'index';
  unique: boolean;
  clustered: boolean;
  keys: string[];
  includes: string[];
  filter: string | null;
};

export type ForeignKeySnapshot = {
  name: string | null;
  columns: string[];
  refTable: string;
  refColumns: string[];
  onDelete: string;
  onUpdate: string;
};

export type CheckSnapshot = { name: string | null; definition: string };

export type TableSnapshot = {
  name: string;
  columns: ColumnSnapshot[];
  indexes: IndexSnapshot[];
  foreignKeys: ForeignKeySnapshot[];
  checks: CheckSnapshot[];
};

export type SchemaSnapshot = { tables: TableSnapshot[] };

type Query = <T>(sqlText: string) => Promise<T[]>;

/** Tables that belong to the control plane; package tables (vertical_, optional-product_) are installed by packages. */
export const DEFAULT_TABLE_PREFIXES = ['base_'];

/**
 * Indexes a package installs on a control-plane table. The private-vertical install creates this one in the
 * background after boot (`vertical_candidate_pipeline_indexes.sqlserver.sql`), so whether the e2e database has
 * it depends on timing. It belongs to the package, not to the baseline.
 */
export const PACKAGE_OWNED_INDEXES: readonly string[] = ['base_user_roles.IX_base_user_roles_user_id_role_name_vertical_pipeline'];
const packageOwnedIndexes = new Set(PACKAGE_OWNED_INDEXES.map((name) => name.toLowerCase()));

const formatType = (row: { type: string; max_length: number; precision: number; scale: number }): string => {
  const t = row.type.toLowerCase();
  if (['nvarchar', 'nchar'].includes(t)) return `${t}(${row.max_length === -1 ? 'max' : row.max_length / 2})`;
  if (['varchar', 'char', 'varbinary', 'binary'].includes(t)) return `${t}(${row.max_length === -1 ? 'max' : row.max_length})`;
  if (['decimal', 'numeric'].includes(t)) return `${t}(${row.precision},${row.scale})`;
  if (['datetime2', 'datetimeoffset', 'time'].includes(t)) return `${t}(${row.scale})`;
  return t;
};

const quote = (name: string): string => `[${name.replace(/]/g, ']]')}]`;

export async function readSchemaSnapshot(
  query: Query,
  prefixes = DEFAULT_TABLE_PREFIXES,
  excludeColumns: readonly string[] = [],
): Promise<SchemaSnapshot> {
  const excluded = new Set(excludeColumns.map((c) => c.toLowerCase()));
  const allTables = await query<{ object_id: number; name: string }>(
    `SELECT t.object_id, t.name FROM sys.tables t WHERE t.schema_id = SCHEMA_ID('dbo') AND t.is_ms_shipped = 0 ORDER BY t.name`,
  );
  const tables = allTables.filter((t) => prefixes.some((p) => t.name.toLowerCase().startsWith(p)));
  const ids = new Set(tables.map((t) => t.object_id));
  const nameById = new Map(allTables.map((t) => [t.object_id, t.name]));

  const columns = await query<{
    object_id: number; column_id: number; name: string; type: string; max_length: number; precision: number;
    scale: number; is_nullable: boolean; is_identity: boolean; seed: string | null; increment: string | null;
    computed: string | null; df_name: string | null; df_def: string | null; df_system: boolean | null;
  }>(`
    SELECT c.object_id, c.column_id, c.name, ty.name AS type, c.max_length, c.precision, c.scale, c.is_nullable,
           c.is_identity, CONVERT(nvarchar(50), ic.seed_value) AS seed, CONVERT(nvarchar(50), ic.increment_value) AS increment,
           cc.definition AS computed, dc.name AS df_name, dc.definition AS df_def, dc.is_system_named AS df_system
    FROM sys.columns c
    JOIN sys.types ty ON ty.user_type_id = c.user_type_id
    LEFT JOIN sys.identity_columns ic ON ic.object_id = c.object_id AND ic.column_id = c.column_id
    LEFT JOIN sys.computed_columns cc ON cc.object_id = c.object_id AND cc.column_id = c.column_id
    LEFT JOIN sys.default_constraints dc ON dc.object_id = c.default_object_id
    ORDER BY c.object_id, c.column_id`);

  const indexes = await query<{
    object_id: number; index_id: number; name: string; is_primary_key: boolean; is_unique_constraint: boolean;
    is_unique: boolean; type_desc: string; filter_definition: string | null; is_system_named: boolean | null;
  }>(`
    SELECT i.object_id, i.index_id, i.name, i.is_primary_key, i.is_unique_constraint, i.is_unique, i.type_desc,
           i.filter_definition, kc.is_system_named
    FROM sys.indexes i
    LEFT JOIN sys.key_constraints kc ON kc.parent_object_id = i.object_id AND kc.unique_index_id = i.index_id
    WHERE i.type > 0 AND i.is_hypothetical = 0
    ORDER BY i.object_id, i.name`);

  const indexColumns = await query<{
    object_id: number; index_id: number; name: string; key_ordinal: number; is_descending_key: boolean; is_included_column: boolean;
  }>(`
    SELECT ic.object_id, ic.index_id, c.name, ic.key_ordinal, ic.is_descending_key, ic.is_included_column
    FROM sys.index_columns ic JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
    ORDER BY ic.object_id, ic.index_id, ic.key_ordinal, c.name`);

  const fks = await query<{
    object_id: number; parent_object_id: number; referenced_object_id: number; name: string; is_system_named: boolean;
    delete_referential_action_desc: string; update_referential_action_desc: string;
  }>(`SELECT object_id, parent_object_id, referenced_object_id, name, is_system_named,
             delete_referential_action_desc, update_referential_action_desc FROM sys.foreign_keys ORDER BY name`);

  const fkColumns = await query<{ constraint_object_id: number; constraint_column_id: number; parent: string; referenced: string }>(`
    SELECT fkc.constraint_object_id, fkc.constraint_column_id, pc.name AS parent, rc.name AS referenced
    FROM sys.foreign_key_columns fkc
    JOIN sys.columns pc ON pc.object_id = fkc.parent_object_id AND pc.column_id = fkc.parent_column_id
    JOIN sys.columns rc ON rc.object_id = fkc.referenced_object_id AND rc.column_id = fkc.referenced_column_id
    ORDER BY fkc.constraint_object_id, fkc.constraint_column_id`);

  const checks = await query<{ parent_object_id: number; name: string; definition: string; is_system_named: boolean }>(
    `SELECT parent_object_id, name, definition, is_system_named FROM sys.check_constraints ORDER BY name`,
  );

  const snapshot: SchemaSnapshot = { tables: [] };
  for (const table of tables) {
    const tableIndexes = indexes.filter((i) => (
      i.object_id === table.object_id && !packageOwnedIndexes.has(`${table.name}.${i.name ?? ''}`.toLowerCase())
    )).map((i): IndexSnapshot => {
      const cols = indexColumns.filter((c) => c.object_id === i.object_id && c.index_id === i.index_id);
      const kind = i.is_primary_key ? 'primary-key' : i.is_unique_constraint ? 'unique-constraint' : 'index';
      return {
        name: kind !== 'index' && i.is_system_named ? null : i.name,
        kind,
        unique: i.is_unique,
        clustered: i.type_desc === 'CLUSTERED',
        keys: cols.filter((c) => !c.is_included_column).sort((a, b) => a.key_ordinal - b.key_ordinal)
          .map((c) => `${c.name}${c.is_descending_key ? ' DESC' : ''}`),
        includes: cols.filter((c) => c.is_included_column).map((c) => c.name).sort(),
        filter: i.filter_definition,
      };
    });
    snapshot.tables.push({
      name: table.name,
      columns: columns.filter((c) => c.object_id === table.object_id && !excluded.has(`${table.name}.${c.name}`.toLowerCase())).map((c) => ({
        name: c.name,
        type: formatType(c),
        nullable: c.is_nullable,
        identity: c.is_identity ? `${c.seed ?? 1},${c.increment ?? 1}` : null,
        computed: c.computed,
        default: c.df_def ? { name: c.df_system ? null : c.df_name, definition: c.df_def } : null,
      })),
      indexes: tableIndexes.sort((a, b) => `${a.kind}${a.name ?? ''}${a.keys}`.localeCompare(`${b.kind}${b.name ?? ''}${b.keys}`)),
      foreignKeys: fks.filter((f) => f.parent_object_id === table.object_id && ids.has(f.referenced_object_id)).map((f) => {
        const cols = fkColumns.filter((c) => c.constraint_object_id === f.object_id);
        return {
          name: f.is_system_named ? null : f.name,
          columns: cols.map((c) => c.parent),
          refTable: nameById.get(f.referenced_object_id) ?? '?',
          refColumns: cols.map((c) => c.referenced),
          onDelete: f.delete_referential_action_desc,
          onUpdate: f.update_referential_action_desc,
        };
      }).sort((a, b) => `${a.refTable}${a.columns}`.localeCompare(`${b.refTable}${b.columns}`)),
      checks: checks.filter((c) => c.parent_object_id === table.object_id)
        .map((c) => ({ name: c.is_system_named ? null : c.name, definition: c.definition }))
        .sort((a, b) => a.definition.localeCompare(b.definition)),
    });
  }
  return snapshot;
}

const constraintPrefix = (name: string | null): string => (name ? `CONSTRAINT ${quote(name)} ` : '');

/** Idempotent CREATE statements: tables (with keys, defaults, checks), then indexes, then foreign keys. */
export function renderBaselineSql(snapshot: SchemaSnapshot, header: string[]): string {
  const out: string[] = [...header.map((line) => `-- ${line}`), ''];
  for (const table of snapshot.tables) {
    const body: string[] = table.columns.map((c) => {
      if (c.computed) return `    ${quote(c.name)} AS ${c.computed}`;
      const parts = [`    ${quote(c.name)} ${c.type}`];
      if (c.identity) parts.push(`IDENTITY(${c.identity})`);
      parts.push(c.nullable ? 'NULL' : 'NOT NULL');
      if (c.default) parts.push(`${constraintPrefix(c.default.name)}DEFAULT ${c.default.definition}`);
      return parts.join(' ');
    });
    for (const index of table.indexes.filter((i) => i.kind !== 'index')) {
      const what = index.kind === 'primary-key' ? 'PRIMARY KEY' : 'UNIQUE';
      body.push(`    ${constraintPrefix(index.name)}${what} ${index.clustered ? 'CLUSTERED' : 'NONCLUSTERED'} (${index.keys.map((k) => k.replace(/^(\S+)/, (m) => quote(m))).join(', ')})`);
    }
    for (const check of table.checks) body.push(`    ${constraintPrefix(check.name)}CHECK ${check.definition}`);
    out.push(`IF OBJECT_ID(N'dbo.${table.name}', N'U') IS NULL`, `  CREATE TABLE dbo.${quote(table.name)} (`, body.join(',\n'), '  );', '');
  }
  for (const table of snapshot.tables) {
    for (const index of table.indexes.filter((i) => i.kind === 'index')) {
      const keys = index.keys.map((k) => k.replace(/^(\S+)/, (m) => quote(m))).join(', ');
      out.push(
        `IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.${table.name}') AND name = N'${index.name}')`,
        `  CREATE ${index.unique ? 'UNIQUE ' : ''}${index.clustered ? 'CLUSTERED' : 'NONCLUSTERED'} INDEX ${quote(index.name ?? '')} ON dbo.${quote(table.name)} (${keys})`
          + (index.includes.length ? ` INCLUDE (${index.includes.map(quote).join(', ')})` : '')
          + (index.filter ? ` WHERE ${index.filter}` : '') + ';',
        '',
      );
    }
  }
  for (const table of snapshot.tables) {
    for (const fk of table.foreignKeys) {
      const guard = fk.name
        ? `IF OBJECT_ID(N'dbo.${fk.name}', N'F') IS NULL`
        : `IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE parent_object_id = OBJECT_ID(N'dbo.${table.name}') AND referenced_object_id = OBJECT_ID(N'dbo.${fk.refTable}'))`;
      const actions = [fk.onDelete !== 'NO_ACTION' ? ` ON DELETE ${fk.onDelete.replace('_', ' ')}` : '', fk.onUpdate !== 'NO_ACTION' ? ` ON UPDATE ${fk.onUpdate.replace('_', ' ')}` : ''].join('');
      out.push(
        guard,
        `  ALTER TABLE dbo.${quote(table.name)} ADD ${constraintPrefix(fk.name)}FOREIGN KEY (${fk.columns.map(quote).join(', ')}) REFERENCES dbo.${quote(fk.refTable)} (${fk.refColumns.map(quote).join(', ')})${actions};`,
        '',
      );
    }
  }
  return out.join('\n');
}

/** Line-level differences between two snapshots, empty when they match. */
export function diffSnapshots(expected: SchemaSnapshot, actual: SchemaSnapshot): string[] {
  const flatten = (s: SchemaSnapshot): Map<string, string> => {
    const m = new Map<string, string>();
    for (const t of s.tables) {
      m.set(`${t.name}`, 'table');
      // A default's constraint name depends on how the column was made (create vs Sequelize alter),
      // not on what it does; only its definition is compared.
      for (const c of t.columns) {
        m.set(`${t.name}.${c.name}`, JSON.stringify({ ...c, default: c.default ? { definition: c.default.definition } : null }));
      }
      t.indexes.forEach((i) => m.set(`${t.name} ${i.kind} ${i.name ?? '(system)'} ${i.keys.join(',')}`, JSON.stringify(i)));
      t.foreignKeys.forEach((f) => m.set(`${t.name} fk ${f.columns.join(',')}->${f.refTable}`, JSON.stringify(f)));
      t.checks.forEach((c) => m.set(`${t.name} check ${c.definition}`, JSON.stringify(c)));
    }
    return m;
  };
  const a = flatten(expected);
  const b = flatten(actual);
  const diffs: string[] = [];
  for (const [key, value] of a) {
    if (!b.has(key)) diffs.push(`missing: ${key}`);
    else if (b.get(key) !== value) diffs.push(`differs: ${key}\n  expected ${value}\n  actual   ${b.get(key)}`);
  }
  for (const key of b.keys()) if (!a.has(key)) diffs.push(`extra: ${key}`);
  return diffs;
}
