import { describe, expect, it } from 'vitest';

import { buildAlterColumnSql } from '../controlPlaneSqlServerUnicode';

describe('buildAlterColumnSql', () => {
  it('drops default constraints before altering chat session json columns', () => {
    const sql = buildAlterColumnSql({
      table: 'base_ai_chat_sessions',
      column: 'messages_json',
      nullable: false,
      defaultSql: "N'[]'",
    });

    expect(sql).toContain('DROP CONSTRAINT');
    expect(sql).toContain("N'messages_json'");
    expect(sql).toContain('NVARCHAR(MAX) NOT NULL');
    expect(sql).toContain("DEFAULT N'[]'");
  });
});
