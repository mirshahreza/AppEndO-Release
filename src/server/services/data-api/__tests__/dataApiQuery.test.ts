import { Op, Sequelize } from 'sequelize';
import { describe, expect, it } from 'vitest';
import {
  buildWhereFromFilter,
  buildComputedAttributeIncludes,
  buildIncludeOptionsFromOperation,
  buildQueryAttributes,
  buildSearchWhere,
  interpolateComputedExpression,
  parseFilterQuery,
  parseIncludeAliases,
  resolveLookupWhere,
} from '../dataApiQuery';
import type { EdgeApiOperation, EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';

const mssql = { getDialect: () => 'mssql' } as unknown as Sequelize;

const sampleModel: EdgeModelDefinition = {
  id: 'model_customers',
  dataSourceId: 'ds_local',
  schema: 'dbo',
  objectName: 'Customers',
  objectType: 'TABLE',
  sequelize: { modelName: 'Customers', tableName: 'customers', schema: 'dbo' },
  columns: [
    {
      name: 'id',
      field: 'id',
      dataType: 'INTEGER',
      sequelizeType: 'INTEGER',
      allowNull: false,
      isPrimaryKey: true,
      isForeignKey: false,
    },
  ],
  primaryKey: 'id',
  associations: [
    {
      id: 'assoc_orders',
      kind: 'hasMany',
      targetModelId: 'model_orders',
      foreignKey: 'customer_id',
      as: 'orders',
      source: 'catalog',
    },
  ],
  schemaFingerprint: 'fp',
  readOnly: false,
  labels: { title: 'Customers' },
  status: 'ready',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

describe('parseFilterQuery', () => {
  it('parses flat filter[field][op] keys', () => {
    expect(parseFilterQuery({
      'filter[statusCode][eq]': '101.002.003',
      'filter[languageCode][eq]': '101.004.001',
      search: 'hello',
    })).toEqual({
      statusCode: { eq: '101.002.003' },
      languageCode: { eq: '101.004.001' },
    });
  });

  it('parses Express/qs nested filter objects (Shop Contents toolbar selects)', () => {
    expect(parseFilterQuery({
      filter: {
        statusCode: { eq: '101.002.003' },
        languageCode: { eq: '101.004.001' },
      },
      search: 'hello',
    })).toEqual({
      statusCode: { eq: '101.002.003' },
      languageCode: { eq: '101.004.001' },
    });
  });

  it('merges flat and nested filter shapes without dropping either', () => {
    expect(parseFilterQuery({
      'filter[title][like]': 'news',
      filter: {
        statusCode: { eq: '101.002.001' },
      },
    })).toEqual({
      title: { like: 'news' },
      statusCode: { eq: '101.002.001' },
    });
  });
});

describe('buildWhereFromFilter', () => {
  const where = (operators: Record<string, string>) => (
    buildWhereFromFilter({ id: operators }, new Set(['id']), sampleModel.columns, mssql)
  );

  it('keeps both ends of a range on one field', () => {
    expect(where({ gte: '2026-12-01', lt: '2027-01-01' }))
      .toEqual({ id: { [Op.and]: [{ [Op.gte]: '2026-12-01' }, { [Op.lt]: '2027-01-01' }] } });
  });

  it('keeps a single operator plain', () => {
    expect(where({ eq: '5' })).toEqual({ id: '5' });
    expect(where({ in: '1, 2' })).toEqual({ id: { [Op.in]: ['1', '2'] } });
  });
});

const column = (name: string): EdgeModelDefinition['columns'][number] => ({
  name,
  field: name,
  dataType: 'nvarchar',
  sequelizeType: 'STRING',
  allowNull: true,
  isPrimaryKey: false,
  isForeignKey: false,
});

const userModel: EdgeModelDefinition = {
  ...sampleModel,
  id: 'model_users',
  columns: [...sampleModel.columns, column('code'), column('password_hash'), column('national_no')],
  associations: [{ ...sampleModel.associations[0], targetModelId: 'model_users', as: 'managers' }],
};

const operationOf = (patch: Partial<EdgeApiOperation>): EdgeApiOperation => ({
  id: 'op',
  method: 'GET',
  kind: 'lookup',
  pathPattern: '/api/users/lookup',
  enabled: true,
  ...patch,
});

describe('hidden columns stay hidden (#327 Q2, Q8)', () => {
  it('a computed field does not bring back every column', () => {
    const attributes = buildQueryAttributes(['id', 'code'], [
      { id: 'c1', outputField: 'total', kind: 'scalar_subquery', expression: '(SELECT 1)' },
    ], userModel);
    expect(Array.isArray(attributes)).toBe(true);
    expect(attributes.map((item) => (Array.isArray(item) ? item[1] : item))).toEqual(['id', 'code', 'total']);
  });

  it('lookup works on a readable column or one the path names, never on another', () => {
    const readable = ['id', 'code'];
    expect(resolveLookupWhere(operationOf({}), { code: 'a1' }, undefined, userModel.columns, readable)).toEqual({ code: 'a1' });
    expect(() => resolveLookupWhere(operationOf({}), { password_hash: 'x' }, undefined, userModel.columns, readable)).toThrow();
    expect(() => resolveLookupWhere(operationOf({}), {}, { national_no: '1' }, userModel.columns, readable)).toThrow();
    expect(resolveLookupWhere(
      operationOf({ pathPattern: '/api/users/by-no/:national_no' }), {}, { national_no: '1' }, userModel.columns, readable,
    )).toEqual({ national_no: '1' });
    // ?code[x]=y arrives as an object, never a value to compare with.
    expect(() => resolveLookupWhere(operationOf({}), { code: { x: 'y' } }, undefined, userModel.columns, readable)).toThrow();
  });

  it('includes only declared relations, without the secret columns of the other table', () => {
    expect(parseIncludeAliases({ include: 'managers' }, operationOf({ kind: 'list' }))).toEqual([]);
    const declared = operationOf({ kind: 'list', includeConfigs: [{ as: 'managers', enabled: true }] });
    const aliases = parseIncludeAliases({ include: 'managers' }, declared);
    expect(aliases).toEqual(['managers']);
    expect(buildIncludeOptionsFromOperation(aliases, declared, userModel))
      .toEqual([{ association: 'managers', attributes: ['id', 'code', 'national_no'] }]);
  });

  it('escapes LIKE wildcards of the caller', () => {
    expect(buildSearchWhere('50%_[a', ['code'], mssql)).toEqual({ [Op.or]: [{ code: { [Op.like]: '%50[%][_][[]a%' } }] });
    expect(buildWhereFromFilter({ code: { startsWith: '%' } }, new Set(['code']), userModel.columns, mssql))
      .toEqual({ code: { [Op.like]: '[%]%' } });
  });
});

describe('dataApiQuery advanced shaping', () => {
  it('returns enabled include aliases when query.include is absent', () => {
    const operation: EdgeApiOperation = {
      id: 'op_list',
      method: 'GET',
      kind: 'list',
      pathPattern: '/api/customers/list',
      enabled: true,
      query: {
        allowFilter: true,
        allowSort: true,
        maxPageSize: 100,
        defaultPageSize: 20,
        includes: ['orders'],
      },
      includeConfigs: [
        { as: 'orders', enabled: true, limit: 3, separate: true, order: '-createdAt' },
      ],
    };

    expect(parseIncludeAliases({}, operation)).toEqual(['orders']);
  });

  it('builds include options with limit and separate flags', () => {
    const operation: EdgeApiOperation = {
      id: 'op_list',
      method: 'GET',
      kind: 'list',
      pathPattern: '/api/customers/list',
      enabled: true,
      includeConfigs: [
        { as: 'orders', enabled: true, limit: 3, separate: true, order: '-createdAt' },
      ],
    };

    const include = buildIncludeOptionsFromOperation(['orders'], operation, sampleModel);
    expect(include).toEqual([{
      association: 'orders',
      limit: 3,
      separate: true,
      order: [['createdAt', 'DESC']],
    }]);
  });

  it('interpolates computed expression placeholders', () => {
    const sql = interpolateComputedExpression(
      '(SELECT COUNT(*) FROM orders o WHERE o.customer_id = {{qualifiedTable}}.{{pk}})',
      sampleModel,
    );
    expect(sql).toContain('dbo.customers.id');
  });

  it('compiles quoted parent.pk placeholders for SQL Server', () => {
    const sql = interpolateComputedExpression(
      '(SELECT COUNT(*)::int FROM orders o WHERE o.customer_id = "{{parent}}"."{{pk}}")',
      sampleModel,
      'mssql',
    );
    expect(sql).toContain('[Customers].[id]');
    expect(sql).not.toContain('::int');
  });

  it('builds computed attribute includes', () => {
    const includes = buildComputedAttributeIncludes([
      {
        id: 'c1',
        outputField: 'orderCount',
        kind: 'scalar_subquery',
        expression: '(SELECT COUNT(*) FROM orders o WHERE o.customer_id = {{qualifiedTable}}.{{pk}})',
      },
    ], sampleModel);

    expect(includes).toHaveLength(1);
    expect(includes[0][1]).toBe('orderCount');
  });
});
