import { describe, expect, it } from 'vitest';
import { diffSnapshots, readSchemaSnapshot, renderBaselineSql, type SchemaSnapshot } from '../sqlServerSchemaSnapshot';

const snapshot: SchemaSnapshot = {
  tables: [
    {
      name: 'base_parent',
      columns: [
        { name: 'id', type: 'int', nullable: false, identity: '1,1', computed: null, default: null },
        { name: 'title', type: 'nvarchar(200)', nullable: true, identity: null, computed: null, default: { name: null, definition: "(N'')" } },
      ],
      indexes: [
        { name: null, kind: 'primary-key', unique: true, clustered: true, keys: ['id'], includes: [], filter: null },
        { name: 'IX_base_parent_title', kind: 'index', unique: false, clustered: false, keys: ['title DESC'], includes: ['id'], filter: '([title] IS NOT NULL)' },
      ],
      foreignKeys: [],
      checks: [{ name: 'CK_base_parent_title', definition: '(len([title])>(0))' }],
    },
    {
      name: 'base_child',
      columns: [{ name: 'parent_id', type: 'int', nullable: false, identity: null, computed: null, default: null }],
      indexes: [],
      foreignKeys: [{ name: 'FK_child_parent', columns: ['parent_id'], refTable: 'base_parent', refColumns: ['id'], onDelete: 'CASCADE', onUpdate: 'NO_ACTION' }],
      checks: [],
    },
  ],
};

describe('sqlServerSchemaSnapshot', () => {
  it('renders idempotent tables, then indexes, then foreign keys', () => {
    const text = renderBaselineSql(snapshot, ['header']);
    expect(text).toContain("IF OBJECT_ID(N'dbo.base_parent', N'U') IS NULL");
    expect(text).toContain('[id] int IDENTITY(1,1) NOT NULL');
    expect(text).toContain("[title] nvarchar(200) NULL DEFAULT (N'')");
    expect(text).toContain('PRIMARY KEY CLUSTERED ([id])');
    expect(text).toContain('CONSTRAINT [CK_base_parent_title] CHECK (len([title])>(0))');
    expect(text).toContain('CREATE NONCLUSTERED INDEX [IX_base_parent_title] ON dbo.[base_parent] ([title] DESC) INCLUDE ([id]) WHERE ([title] IS NOT NULL);');
    expect(text).toContain('ADD CONSTRAINT [FK_child_parent] FOREIGN KEY ([parent_id]) REFERENCES dbo.[base_parent] ([id]) ON DELETE CASCADE;');
    expect(text.indexOf('CREATE NONCLUSTERED INDEX')).toBeGreaterThan(text.lastIndexOf('CREATE TABLE'));
    expect(text.indexOf('FOREIGN KEY')).toBeGreaterThan(text.indexOf('CREATE NONCLUSTERED INDEX'));
  });

  it('reports missing, extra and changed objects', () => {
    const changed: SchemaSnapshot = structuredClone(snapshot);
    changed.tables[0].columns[1].nullable = false;
    changed.tables[1].columns.push({ name: 'extra', type: 'bit', nullable: true, identity: null, computed: null, default: null });
    changed.tables[0].checks = [];
    const diffs = diffSnapshots(snapshot, changed);
    expect(diffs.some((d) => d.startsWith('differs: base_parent.title'))).toBe(true);
    expect(diffs).toContain('extra: base_child.extra');
    expect(diffs).toContain('missing: base_parent check (len([title])>(0))');
    expect(diffSnapshots(snapshot, structuredClone(snapshot))).toEqual([]);
    const renamedDefault: SchemaSnapshot = structuredClone(snapshot);
    renamedDefault.tables[0].columns[1].default = { name: 'DF_base_parent_title', definition: "(N'')" };
    expect(diffSnapshots(snapshot, renamedDefault)).toEqual([]);
  });

  it('keeps only control-plane tables and drops system-generated names', async () => {
    const rows: Record<string, unknown[]> = {
      'sys.tables': [{ object_id: 1, name: 'base_a' }, { object_id: 2, name: 'vertical_members' }],
      'sys.columns': [
        { object_id: 1, column_id: 1, name: 'id', type: 'nvarchar', max_length: -1, precision: 0, scale: 0, is_nullable: false, is_identity: false, seed: null, increment: null, computed: null, df_name: 'DF__base_a__id__1A2B', df_def: "('x')", df_system: true },
        { object_id: 1, column_id: 2, name: 'title_ar', type: 'nvarchar', max_length: -1, precision: 0, scale: 0, is_nullable: true, is_identity: false, seed: null, increment: null, computed: null, df_name: null, df_def: null, df_system: null },
      ],
      'sys.indexes': [{ object_id: 1, index_id: 1, name: 'PK__base_a__3213', is_primary_key: true, is_unique_constraint: false, is_unique: true, type_desc: 'CLUSTERED', filter_definition: null, is_system_named: true }],
      'sys.index_columns': [{ object_id: 1, index_id: 1, name: 'id', key_ordinal: 1, is_descending_key: false, is_included_column: false }],
      'sys.foreign_keys ': [],
      'sys.foreign_key_columns': [],
      'sys.check_constraints': [],
    };
    const query = async <T,>(text: string): Promise<T[]> => {
      const key = Object.keys(rows).find((k) => text.includes(`FROM ${k}`)) ?? '';
      return (rows[key] ?? []) as T[];
    };
    const result = await readSchemaSnapshot(query, ['base_'], ['base_a.title_ar']);
    expect(result.tables.map((t) => t.name)).toEqual(['base_a']);
    expect(result.tables[0].columns[0]).toMatchObject({ type: 'nvarchar(max)', default: { name: null } });
    expect(result.tables[0].indexes[0]).toMatchObject({ kind: 'primary-key', name: null, keys: ['id'] });
    expect(result.tables[0].columns.map((c) => c.name)).toEqual(['id']);
  });
});
