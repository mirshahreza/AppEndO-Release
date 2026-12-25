import { DataTypes, Sequelize, type Model, type ModelStatic } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  sequelize: null as unknown as import('sequelize').Sequelize,
  Items: null as unknown,
  tableName: 'items',
}));

const column = (name: string, sequelizeType = 'STRING', isPrimaryKey = false) => ({
  name, field: name, dataType: sequelizeType === 'INTEGER' ? 'integer' : 'text', sequelizeType, allowNull: true, isPrimaryKey, isForeignKey: false,
});

const COLUMNS = [
  column('id', 'INTEGER', true),
  column('title'),
  column('ownerId', 'INTEGER'),
  column('password_hash'),
  column('createdBy', 'INTEGER'),
  column('updatedBy', 'INTEGER'),
];

vi.mock('../dataApiRuntimePolicy', () => ({ invalidateDataApiDefinitionCache: vi.fn(async () => undefined) }));
vi.mock('../edgeApiStore', () => ({
  getSharedEdgeApiDefinitionById: () => ({
    id: 'ea_items',
    edgeModelId: 'em_items',
    operations: [
      { id: 'create', kind: 'create', enabled: true, fields: { write: ['title', 'createdBy', 'updatedBy'], read: ['title'] } },
      { id: 'create_default', kind: 'create', enabled: true },
      { id: 'patch', kind: 'patch', enabled: true, fields: { write: ['title', 'createdBy', 'updatedBy'] } },
      {
        id: 'list',
        kind: 'list',
        enabled: true,
        fields: { read: ['id', 'title'] },
        computedFields: [{ id: 'c', outputField: 'one', kind: 'scalar_subquery', expression: '(SELECT 1)' }],
      },
    ],
  }),
}));
vi.mock('../edgeModelStore', () => {
  const readModel = () => ({
    id: 'em_items', dataSourceId: 'ds', objectName: 'items', sequelize: { modelName: 'items', tableName: state.tableName }, primaryKey: 'id', columns: COLUMNS,
  });
  return { getEdgeModelById: readModel, getSharedEdgeModelById: readModel, listEdgeModels: () => [] };
});
vi.mock('../sequelize/associationRegistry', () => ({ loadAssociationContext: () => ({ defs: [] }) }));
vi.mock('../sequelize/edgeSequelizeFactory', () => ({
  EdgeSequelizeFactory: class {
    getOrCreate = async () => state.sequelize;
    buildModelGraph = () => new Map([['em_items', state.Items]]);
  },
}));
vi.mock('../../../db/controlPlaneSequelize', () => ({ getControlPlaneSequelize: () => null }));
vi.mock('../../../domain/record-events/dataApiHistory', () => ({
  prepareDataApiWriteBody: (body: unknown) => body,
  emitDataApiHistory: async () => undefined,
  emitDataApiAccessDenied: () => undefined,
}));
vi.mock('../../attributes/sessionContext.service', () => ({ getSessionContextForUser: async () => ({ serverContext: {} }) }));
vi.mock('../../record-policy/sessionScope.service', () => ({
  resolveSessionScope: async () => ({ userId: 7, roles: ['USER'], isAdmin: false, serverContext: {}, userAttrs: {}, scope: {}, scopeHash: 's' }),
}));

import { DataApiExecutor } from '../dataApiExecutor';

const run = (operationId: string, body?: unknown, extra: Record<string, unknown> = {}) => (
  new DataApiExecutor({ getDataSources: () => [{ id: 'ds', name: 'ds', type: 'SQLite' } as never] })
    .execute({ edgeApiDefinitionId: 'ea_items', operationId, body, skipPublishCheck: true, actorUserId: 7, ...extra })
);
const rows = () => (state.Items as ModelStatic<Model>).findAll({ raw: true }) as unknown as Promise<Array<Record<string, unknown>>>;

beforeAll(async () => {
  state.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  state.Items = state.sequelize.define('items', Object.fromEntries(COLUMNS.map((item) => [item.field, item.isPrimaryKey
    ? { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true }
    : { type: item.sequelizeType === 'INTEGER' ? DataTypes.INTEGER : DataTypes.STRING }])), { tableName: 'items', timestamps: false });
  await state.sequelize.sync();
});
afterAll(() => state.sequelize.close());
beforeEach(async () => {
  state.tableName = 'items';
  await (state.Items as ModelStatic<Model>).destroy({ where: {}, truncate: true });
  await (state.Items as ModelStatic<Model>).create({ id: 1, title: 'old', ownerId: 3, password_hash: 'secret', createdBy: 3 });
});

describe('DataApiExecutor write fields (#327 Q1)', () => {
  it('create stores only fields.write and answers only with readable fields and the key', async () => {
    const result = await run('create', { id: 99, title: 'new', ownerId: 5, password_hash: 'x', createdBy: 1234, unknown: 1 });
    const created = (await rows()).find((row) => row.title === 'new')!;
    expect(created).toMatchObject({ ownerId: null, password_hash: null, createdBy: 7, updatedBy: 7 });
    expect(created.id).not.toBe(99);
    expect(result.data).toEqual({ id: created.id, title: 'new' });
  });

  it('create without a field list never accepts secrets or the key', async () => {
    await run('create_default', { id: 99, title: 'new', ownerId: 5, password_hash: 'x' });
    const created = (await rows()).find((row) => row.title === 'new')!;
    expect(created).toMatchObject({ ownerId: 5, password_hash: null });
    expect(created.id).not.toBe(99);
  });

  it('update drops extra columns of a whole-row save and keeps the server stamps', async () => {
    await run('patch', { id: 1, title: 'changed', ownerId: 7, password_hash: 'x', createdBy: 7, updatedBy: 1 }, { params: { pk: '1' } });
    expect((await rows())[0]).toMatchObject({ id: 1, title: 'changed', ownerId: 3, password_hash: 'secret', createdBy: 3, updatedBy: 7 });
  });

  it('refuses a request with nothing to write', async () => {
    await expect(run('patch', { ownerId: 7 }, { params: { pk: '1' } })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('refuses a write when the real table is a base_ table (#327 Q4)', async () => {
    state.tableName = 'base_users';
    await expect(run('patch', { title: 'x' }, { params: { pk: '1' } })).rejects.toMatchObject({ statusCode: 403 });
    await expect(run('list')).resolves.toMatchObject({ success: true });
  });

  it('a list with a computed field returns only readable columns (#327 Q2)', async () => {
    expect((await run('list')).data).toEqual([{ id: 1, title: 'old', one: 1 }]);
  });
});
