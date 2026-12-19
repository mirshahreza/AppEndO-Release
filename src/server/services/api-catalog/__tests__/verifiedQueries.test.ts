import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';
import { getVerifiedQueryModel } from '../../../domain/verified-queries/verifiedQuerySequelizeModels';
import * as repository from '../../../domain/verified-queries/verifiedQueryRepository';
import { getUserModel } from '../../../domain/users/userSequelizeModels';
import { OperationRegistry, type OperationDefinition } from '../operationRegistry';
import { createOperationExecutor, type OperationExecutorDeps } from '../operationExecutor';
import { createSavedOperationReference } from '../savedOperationReference';
import {
  createVerifiedQueriesService,
  type VerifiedQueriesDeps,
  type VerifiedQueryCaller,
} from '../verifiedQueries.service';
import { executeFindVerifiedQueries } from '../../ai/mcp/builtin/verifiedQueryTools';

/** #31 decision 16 — the verified-query library: storage, saving, finding and reuse checks. */

const operation = (id: string, extra: Partial<OperationDefinition> = {}): OperationDefinition => ({
  id,
  catalogId: 'core',
  routes: [{ method: 'GET', path: `/api/${id.replace(/\./g, '/')}` }],
  summary: 'Reads data.',
  purpose: 'Answer a question.',
  titleKey: `apiCatalog.ops.${id}.title`,
  examplesKey: `apiCatalog.ops.${id}.examples`,
  input: {
    type: 'object',
    properties: {
      year: { type: 'integer', description: 'Year.' },
      status: { type: 'string', description: 'Status.', enum: ['open', 'closed'] },
    },
    additionalProperties: false,
  },
  risk: 'read',
  ...extra,
});

const salesPivot = operation('data.sales.pivot');
const ordersByStatus = operation('data.orders.byStatus');
const hiddenReport = operation('data.payroll.report');
const createOrder = operation('data.orders.create', { routes: [{ method: 'POST', path: '/api/orders' }], risk: 'write' });

const developer: VerifiedQueryCaller = { userId: 1, principal: { isAdmin: false, roles: ['DEVELOPER'] } };
const admin: VerifiedQueryCaller = { userId: 2, principal: { isAdmin: true, roles: ['ADMIN'] } };
const staff: VerifiedQueryCaller = { userId: 9, principal: { isAdmin: false, roles: ['STAFF'] } };

const salesModel = {
  id: 'em_sales',
  objectName: 'Sales',
  semantic: { synonyms: { fa: ['فروش', 'درآمد'], en: ['revenue'] } },
} as unknown as EdgeModelDefinition;

let sequelize: Sequelize;
let registry: OperationRegistry;
let notifyMismatch: ReturnType<typeof vi.fn>;

const setup = (overrides: Partial<OperationExecutorDeps> = {}) => {
  const executor = createOperationExecutor({
    registry,
    loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['core']) }),
    loadOverrides: async () => new Map(),
    // A STAFF user cannot reach the payroll report; admins and developers reach everything.
    canAccessRoute: async (route, principal) => principal.isAdmin || (principal.roles ?? []).includes('DEVELOPER') || !route.path.includes('payroll'),
    resolveIdentity: () => null,
    dispatch: vi.fn(async () => ({ statusCode: 200, body: {} })),
    writeCallLog: vi.fn(async () => undefined),
    ...overrides,
  });
  const deps: VerifiedQueriesDeps = {
    repository,
    resolveExecutor: async () => executor,
    getOperation: (id) => registry.get(id),
    listModels: () => [salesModel],
    dataSourceType: (id) => (id === 'ds-main' ? 'SQL Server' : id === 'ds-mongo' ? 'MongoDB' : null),
    notifyMismatch: notifyMismatch as unknown as VerifiedQueriesDeps['notifyMismatch'],
  };
  return createVerifiedQueriesService(deps);
};

beforeEach(async () => {
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  repository.configureVerifiedQuerySequelizeForTests(sequelize);
  await getUserModel(sequelize).sync();
  await getVerifiedQueryModel(sequelize).sync();
  registry = new OperationRegistry();
  registry.register([salesPivot, ordersByStatus, hiddenReport, createOrder]);
  notifyMismatch = vi.fn(async () => undefined);
});

afterEach(async () => {
  repository.configureVerifiedQuerySequelizeForTests(null);
  await sequelize.close();
});

describe('verified-query repository', () => {
  it('round-trips both answer kinds, edits and deletes', async () => {
    const reference = createSavedOperationReference(salesPivot, { year: 2026 }, new Date('2026-12-01T00:00:00Z'));
    const saved = await repository.createVerifiedQuery({
      question: { text: 'فروش امسال چقدر بوده؟', culture: 'ir' },
      alternateQuestions: ['total sales this year'],
      answer: { kind: 'operation', reference },
      edgeModelIds: ['em_sales'],
      note: 'Checked against the finance report.',
      verifiedBy: 1,
      verifiedAt: new Date('2026-12-02T10:00:00Z'),
    });
    expect(saved).toMatchObject({
      question: { text: 'فروش امسال چقدر بوده؟', culture: 'ir' },
      alternateQuestions: ['total sales this year'],
      answer: { kind: 'operation', reference },
      edgeModelIds: ['em_sales'],
      note: 'Checked against the finance report.',
      verifiedBy: 1,
      verifiedAt: '2026-12-02T10:00:00.000Z',
    });

    const sql = await repository.createVerifiedQuery({
      question: { text: 'how many open orders', culture: 'us' },
      answer: { kind: 'sql', dataSourceId: 'ds-main', sql: 'SELECT COUNT(*) FROM dbo.Orders' },
      verifiedBy: 2,
    });
    expect(await repository.getVerifiedQuery(sql.id)).toMatchObject({ answer: { kind: 'sql', dataSourceId: 'ds-main', sql: 'SELECT COUNT(*) FROM dbo.Orders' } });
    expect((await repository.listVerifiedQueries({ answerKinds: ['operation'] })).map((item) => item.id)).toEqual([saved.id]);

    const updated = await repository.updateVerifiedQuery(saved.id, { alternateQuestions: ['sales this year', 'revenue 2026'], note: null, updatedBy: 2 });
    expect(updated).toMatchObject({ alternateQuestions: ['sales this year', 'revenue 2026'], answer: { kind: 'operation', reference } });
    expect(updated?.note).toBeUndefined();
    expect(updated?.updatedAt).toBeTruthy();

    expect(await repository.deleteVerifiedQuery(sql.id)).toBe(true);
    expect(await repository.getVerifiedQuery(sql.id)).toBeNull();
    expect(await repository.deleteVerifiedQuery(sql.id)).toBe(false);
  });

  it('names the verifiers', async () => {
    const user = await getUserModel(sequelize).create({ username: 'sara', passwordHash: 'x' } as never);
    const names = await repository.verifierNames([Number(user.get('id')), 999]);
    expect(names.get(Number(user.get('id')))).toBe('sara');
    expect(names.has(999)).toBe(false);
  });
});

describe('saving a verified query from a chat turn', () => {
  it('saves a read operation as a saved reference with its contract, as the saver', async () => {
    const service = setup();
    const saved = await service.save({
      questionText: 'sales by month in 2026',
      answerKind: 'operation',
      operationId: 'data.sales.pivot',
      operationArguments: { year: 2026 },
      edgeModelIds: ['em_sales'],
    }, developer);
    expect(saved.question).toEqual({ text: 'sales by month in 2026', culture: 'us' });
    expect(saved.answer).toMatchObject({
      kind: 'operation',
      reference: { operationId: 'data.sales.pivot', arguments: { year: 2026 }, contract: { id: 'data.sales.pivot', risk: 'read' } },
    });
    expect(saved.verifiedBy).toBe(developer.userId);
  });

  it('guesses Persian culture from the text', async () => {
    const saved = await setup().save({ questionText: 'فروش ماهانه', answerKind: 'operation', operationId: 'data.sales.pivot' }, admin);
    expect(saved.question.culture).toBe('ir');
  });

  it('refuses a write operation, an unknown one, bad arguments and unknown models', async () => {
    const service = setup();
    await expect(service.save({ questionText: 'new order', answerKind: 'operation', operationId: 'data.orders.create' }, admin))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(service.save({ questionText: 'x', answerKind: 'operation', operationId: 'data.nope' }, admin))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(service.save({ questionText: 'x', answerKind: 'operation', operationId: 'data.orders.byStatus', operationArguments: { status: 'lost' } }, admin))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(service.save({ questionText: 'x', answerKind: 'operation', operationId: 'data.sales.pivot', edgeModelIds: ['em_nope'] }, admin))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('saves read-only SQL for developers, checked by the query_readonly parser', async () => {
    const service = setup();
    const saved = await service.save({ questionText: 'open orders', answerKind: 'sql', dataSourceId: 'ds-main', sql: 'SELECT COUNT(*) AS n FROM dbo.Orders WHERE Status = ?' }, developer);
    expect(saved.answer).toEqual({ kind: 'sql', dataSourceId: 'ds-main', sql: 'SELECT COUNT(*) AS n FROM dbo.Orders WHERE Status = ?' });
    await expect(service.save({ questionText: 'x', answerKind: 'sql', dataSourceId: 'ds-main', sql: 'DELETE FROM dbo.Orders' }, developer))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(service.save({ questionText: 'x', answerKind: 'sql', dataSourceId: 'ds-gone', sql: 'SELECT 1' }, developer))
      .rejects.toMatchObject({ statusCode: 400 });
    await expect(service.save({ questionText: 'x', answerKind: 'sql', dataSourceId: 'ds-mongo', sql: 'SELECT 1' }, developer))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('refuses a regular user, for both kinds', async () => {
    const service = setup();
    await expect(service.save({ questionText: 'sales', answerKind: 'operation', operationId: 'data.sales.pivot' }, staff))
      .rejects.toMatchObject({ statusCode: 403 });
    await expect(service.save({ questionText: 'sales', answerKind: 'sql', dataSourceId: 'ds-main', sql: 'SELECT 1' }, staff))
      .rejects.toMatchObject({ statusCode: 403 });
    await expect(service.list(staff)).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('finding verified queries', () => {
  const seed = async () => {
    const service = setup();
    const sales = await service.save({ questionText: 'total sales per month this year', alternateQuestions: ['جمع فروش هر ماه امسال'], answerKind: 'operation', operationId: 'data.sales.pivot', operationArguments: { year: 2026 }, edgeModelIds: ['em_sales'] }, admin);
    const orders = await service.save({ questionText: 'how many orders are open', alternateQuestions: ['چند سفارش باز داریم'], answerKind: 'operation', operationId: 'data.orders.byStatus', operationArguments: { status: 'open' } }, admin);
    const payroll = await service.save({ questionText: 'payroll total for the month', answerKind: 'operation', operationId: 'data.payroll.report' }, admin);
    const sql = await service.save({ questionText: 'how many orders were cancelled', answerKind: 'sql', dataSourceId: 'ds-main', sql: 'SELECT COUNT(*) FROM dbo.Orders WHERE Status = \'C\'' }, developer);
    return { service, sales, orders, payroll, sql };
  };

  it('ranks the right one first for an English and a Persian question', async () => {
    const { service, sales, orders } = await seed();
    expect((await service.find('how many open orders do we have', admin))[0]).toMatchObject({
      id: orders.id,
      answer: { kind: 'operation', operationId: 'data.orders.byStatus', arguments: { status: 'open' } },
    });
    expect((await service.find('سفارش‌های باز چندتاست', admin))[0]?.id).toBe(orders.id);
    // "درآمد" is only a synonym of the linked Sales model.
    expect((await service.find('درآمد ماهانه', admin))[0]?.id).toBe(sales.id);
  });

  it('a regular user never sees SQL answers nor queries over operations they cannot see', async () => {
    const { service, sql, payroll, orders } = await seed();
    const asStaff = await service.find('how many orders cancelled payroll total', staff, 10);
    const ids = asStaff.map((item) => item.id);
    expect(ids).not.toContain(sql.id);
    expect(ids).not.toContain(payroll.id);
    expect(ids).toContain(orders.id);
    expect(asStaff.every((item) => item.answer.kind === 'operation')).toBe(true);
    // Someone else's missing access is not a broken query: the owner is not told.
    expect(notifyMismatch).not.toHaveBeenCalled();

    const asDeveloper = (await service.find('how many orders cancelled', developer, 10)).map((item) => item.id);
    expect(asDeveloper).toContain(sql.id);
  });

  it('validates the reference before reuse: a broken one is skipped and its owner told once', async () => {
    const { orders } = await seed();
    // The operation narrowed its enum after the query was saved: a breaking change.
    registry = new OperationRegistry();
    registry.register([salesPivot, hiddenReport, createOrder, { ...ordersByStatus, input: { ...ordersByStatus.input, properties: { ...ordersByStatus.input.properties, status: { type: 'string', description: 'Status.', enum: ['closed'] } } } }]);
    const service = setup();
    expect((await service.find('how many orders are open', staff)).map((item) => item.id)).not.toContain(orders.id);
    expect(notifyMismatch).toHaveBeenCalledTimes(1);
    expect(notifyMismatch).toHaveBeenCalledWith(
      { userId: admin.userId },
      expect.objectContaining({ operationId: 'data.orders.byStatus' }),
      expect.objectContaining({ ok: false, reason: 'breaking_change' }),
      expect.objectContaining({ href: expect.stringContaining('verifiedQueries=1') }),
    );
    await service.find('orders open', staff);
    expect(notifyMismatch).toHaveBeenCalledTimes(1);
  });

  it('find_verified_queries runs as the chat user', async () => {
    const { orders, sql } = await seed();
    const service = setup();
    const result = await executeFindVerifiedQueries(
      { question: 'how many orders are open or cancelled', limit: 10 },
      { mode: 'agent', allowedGroups: [], actorUserId: staff.userId, docAccessPrincipal: staff.principal },
      service,
    );
    expect(result.ok).toBe(true);
    const ids = (result.data?.items ?? []).map((item) => item.id);
    expect(ids).toContain(orders.id);
    expect(ids).not.toContain(sql.id);
    expect((await executeFindVerifiedQueries({}, undefined, service)).ok).toBe(false);
  });
});
