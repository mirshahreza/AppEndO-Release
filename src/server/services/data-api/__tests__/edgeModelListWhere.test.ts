import { describe, expect, it } from 'vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';
import { edgeColumnListWhere, edgeModelListWhereColumns } from '../edgeModelListWhere';

type Column = EdgeModelDefinition['columns'][number];

const column = (field: string, dataType: string, extra: Partial<Column> = {}): Column => ({
  name: field,
  field,
  dataType,
  sequelizeType: 'STRING',
  allowNull: true,
  isPrimaryKey: false,
  isForeignKey: false,
  ...extra,
});

describe('edgeColumnListWhere', () => {
  it('types columns from the SQL dataType, not sequelizeType', () => {
    expect(edgeColumnListWhere(column('createdAt', 'datetime2'))?.type).toBe('date');
    expect(edgeColumnListWhere(column('membershipOn', 'date'))?.type).toBe('date');
    expect(edgeColumnListWhere(column('statPoints', 'int'))?.type).toBe('number');
    expect(edgeColumnListWhere(column('cardFlowVisibility', 'bit'))?.type).toBe('boolean');
    expect(edgeColumnListWhere(column('firstName', 'nvarchar'))?.type).toBe('string');
  });

  it('matches meaningful text and unique codes in part', () => {
    for (const field of ['firstName', 'familyName', 'note', 'username', 'nationalId', 'phone1', 'email', 'referrerUsername', 'familyCode']) {
      expect(edgeColumnListWhere(column(field, 'nvarchar'))?.preferContains, field).toBe(true);
    }
  });

  it('matches ids, foreign keys and reference codes exactly, even when stored as text', () => {
    expect(edgeColumnListWhere(column('addrRegionId', 'nvarchar'))?.preferContains).toBe(false);
    expect(edgeColumnListWhere(column('genderCode', 'nvarchar', { isForeignKey: true }))?.preferContains).toBe(false);
    expect(edgeColumnListWhere(column('registrationChannelCode', 'nvarchar'))?.preferContains).toBe(false);
    expect(edgeColumnListWhere(column('id', 'bigint', { isPrimaryKey: true }))).toMatchObject({ type: 'number', preferContains: false });
    expect(edgeColumnListWhere(column('nakhebinId', 'bigint', { isForeignKey: true }))).toMatchObject({ type: 'number', preferContains: false });
  });

  it('leaves binary and JSON columns out', () => {
    expect(edgeColumnListWhere(column('pictureFilebody', 'varbinary'))).toBeNull();
    expect(edgeColumnListWhere(column('payload', 'json'))).toBeNull();
  });
});

describe('edgeModelListWhereColumns', () => {
  it('maps every filterable column and skips the rest', () => {
    const map = edgeModelListWhereColumns({
      columns: [column('username', 'nvarchar'), column('pictureFilebody', 'varbinary'), column('addrRegionId', 'nvarchar')],
    } as EdgeModelDefinition);
    expect(Object.keys(map).sort()).toEqual(['addrRegionId', 'username']);
  });
});
