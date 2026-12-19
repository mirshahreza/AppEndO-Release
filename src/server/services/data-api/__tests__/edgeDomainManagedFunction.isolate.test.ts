import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataTypes, Sequelize, type ModelStatic, type Model } from 'sequelize';
import { resetIsolatePoolForTests } from '../../../../core/api/isolate/isolatePool';

const state = vi.hoisted(() => ({
  sequelize: null as unknown,
  models: new Map<string, unknown>(),
}));

vi.mock('../dataApiPublishedRuntime', () => ({
  configureDataApiPublishedRuntime: vi.fn(),
  resolvePublishedEdgeModel: vi.fn(async (edgeModelId: string) => {
    const ModelClass = state.models.get(edgeModelId);
    if (!ModelClass) throw new Error(`Edge model not found: ${edgeModelId}`);
    return {
      Model: ModelClass,
      model: { id: edgeModelId, tableName: edgeModelId },
      source: { id: 'ds_test', name: 'Test', type: 'sqlite', host: 'secret-host', password: 'secret' },
      sequelize: state.sequelize,
    };
  }),
}));

import { runEdgeDomainActionManagedFunction } from '../edgeDomainManagedFunction';

const createRes = () => {
  const out = { statusCode: 200, body: undefined as unknown, headersSent: false };
  const res = {
    get headersSent() {
      return out.headersSent;
    },
    status(code: number) {
      out.statusCode = code;
      return res;
    },
    json(body: unknown) {
      out.body = body;
      out.headersSent = true;
      return res;
    },
    send(body: unknown) {
      out.body = body;
      out.headersSent = true;
      return res;
    },
  };
  return { res, out };
};

const runAction = async (code: string, body: Record<string, unknown> = {}) => {
  const { res, out } = createRes();
  await runEdgeDomainActionManagedFunction(
    { body, query: {}, params: {}, method: 'POST', headers: {}, auth: { userId: 3 } } as never,
    res as never,
    { id: 'fn_test', name: 'action', folder: 'crm', code, timeoutMs: 5000 },
    { id: '1' },
    { getDataSources: () => [] },
  );
  return out;
};

let Customers: ModelStatic<Model>;

describe('edge domain actions run in the isolate with Sequelize proxies', () => {
  beforeAll(async () => {
    const sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    Customers = sequelize.define('Customer', {
      name: { type: DataTypes.STRING, allowNull: false },
      stage: { type: DataTypes.STRING, allowNull: false },
      score: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    }, { tableName: 'customers' });
    await sequelize.sync();
    await Customers.bulkCreate([
      { name: 'Ada', stage: 'lead', score: 1 },
      { name: 'Grace', stage: 'won', score: 5 },
      { name: 'Linus', stage: 'lead', score: 2 },
    ]);
    state.sequelize = sequelize;
    state.models.set('em_customers', Customers);
  });

  afterAll(async () => {
    await resetIsolatePoolForTests();
    await (state.sequelize as Sequelize).close();
  });

  it('queries with Op operators, reads instances and plain values', async () => {
    const out = await runAction(`
      async function handler(): Promise<void> {
        const { Model: Customers, source } = await resolvePublishedEdgeModel('em_customers');
        const rows = await Customers.findAll({ where: { name: { [Op.in]: ['Ada', 'Linus'] } }, order: [['name', 'ASC']] });
        const page = await Customers.findAndCountAll({ where: { stage: 'lead' }, limit: 1 });
        const total = await Customers.count();
        res.json({
          names: rows.map((row: any) => row.get('name')),
          plain: rows[0].get({ plain: true }).stage,
          viaProperty: rows[1].name,
          pageCount: page.count,
          pageRows: page.rows.length,
          total,
          sourceKeys: Object.keys(source).sort(),
          userId: req.auth.userId,
          param: params.id,
        });
      }
    `);
    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({
      names: ['Ada', 'Linus'],
      plain: 'lead',
      viaProperty: 'Linus',
      pageCount: 2,
      pageRows: 1,
      total: 3,
      sourceKeys: ['id', 'name', 'type'],
      userId: 3,
      param: '1',
    });
  });

  it('commits a managed transaction with a locked read and an instance update', async () => {
    const out = await runAction(`
      async function handler(): Promise<void> {
        const { Model: Customers, sequelize } = await resolvePublishedEdgeModel('em_customers');
        const updated = await sequelize.transaction(async (t: any) => {
          const row = await Customers.findOne({ where: { name: 'Ada' }, transaction: t, lock: t.LOCK.UPDATE });
          await row.update({ stage: 'won', score: row.get('score') + 10 }, { transaction: t });
          return row.get({ plain: true });
        });
        res.status(201).json({ stage: updated.stage, score: updated.score });
      }
    `);
    expect(out.statusCode).toBe(201);
    expect(out.body).toEqual({ stage: 'won', score: 11 });
    const ada = await Customers.findOne({ where: { name: 'Ada' } });
    expect(ada?.get('stage')).toBe('won');
  });

  it('rolls back a managed transaction when the callback throws', async () => {
    const out = await runAction(`
      async function handler(): Promise<void> {
        const { Model: Customers, sequelize } = await resolvePublishedEdgeModel('em_customers');
        try {
          await sequelize.transaction(async (t: any) => {
            await Customers.create({ name: 'Temp', stage: 'lead' }, { transaction: t });
            throw new Error('abort');
          });
        } catch (error: any) {
          res.status(409).json({ error: error.message });
        }
      }
    `);
    expect(out.statusCode).toBe(409);
    expect(out.body).toEqual({ error: 'abort' });
    expect(await Customers.count({ where: { name: 'Temp' } })).toBe(0);
  });

  it('runs raw queries with QueryTypes and replacements', async () => {
    const out = await runAction(`
      async function handler(): Promise<void> {
        const { sequelize } = await resolvePublishedEdgeModel('em_customers');
        const rows = await sequelize.query('SELECT name FROM customers WHERE score >= :min ORDER BY name', {
          replacements: { min: 5 },
          type: QueryTypes.SELECT,
        });
        res.json({ rows });
      }
    `);
    expect(out.body).toEqual({ rows: [{ name: 'Ada' }, { name: 'Grace' }] });
  });

  it('has no Node access and reports thrown errors as 500', async () => {
    const out = await runAction(`
      async function handler(): Promise<void> {
        if (typeof process !== 'undefined' || typeof require !== 'undefined') {
          res.json({ escaped: true });
          return;
        }
        throw new Error('domain rule failed');
      }
    `);
    expect(out.statusCode).toBe(500);
    expect(out.body).toEqual({ success: false, error: 'domain rule failed' });
  });

  it('fails when the action sends no response', async () => {
    const out = await runAction('async function handler(): Promise<void> { return; }');
    expect(out.statusCode).toBe(500);
    expect(out.body).toEqual({ success: false, error: 'Edge domain action finished without sending a response.' });
  });
});
