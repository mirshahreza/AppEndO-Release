import http from 'http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorMiddleware } from '../../middleware/error.middleware';

/**
 * #31 Phase 2 (decision 13) — POST /api/api-catalog/draft-description: the assistant drafts a runtime
 * API's chat description for its builder (admins and developers). The model is mocked; nothing is saved.
 */

const processChat = vi.hoisted(() => vi.fn(async () => ''));
const insertManagedFunction = vi.hoisted(() => vi.fn());
const updateManagedFunction = vi.hoisted(() => vi.fn());

vi.mock('../../middleware/auth.middleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../middleware/auth.middleware')>()),
  requireAuth: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    const roles = String(req.headers['x-test-roles'] ?? '').split(',').filter(Boolean);
    (req as express.Request & { auth?: unknown }).auth = { userId: 7, email: 'test@example.com', role: roles[0] ?? '', roles };
    next();
  },
}));

vi.mock('../../../core/ai/AiManager', () => ({
  aiManager: {
    getSettings: () => ({ enabled: true }),
    processChat,
    // #31 A5 — draft tasks look up the model to read its profile.
    resolveModel: (id: string) => ({ entry: { id, name: id, provider: 'openai', modelId: id, enabled: true, capabilities: { chat: true } } }),
  },
}));

vi.mock('../../services/ai/fieldAssistModelResolver', () => ({
  resolveFieldAssistChatModelId: () => 'test-model',
}));

vi.mock('../../domain/functions/functionRepository', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../domain/functions/functionRepository')>()),
  insertManagedFunction,
  updateManagedFunction,
}));

vi.mock('../../services/data-api/edgeModelStore', () => ({
  getEdgeModelById: (id: string) => (id === 'model-customers'
    ? {
      id: 'model-customers',
      dataSourceId: 'ds-1',
      schema: null,
      objectName: 'Customers',
      objectType: 'TABLE',
      sequelize: { modelName: 'Customers', tableName: 'Customers' },
      primaryKey: 'Id',
      columns: [
        { name: 'Id', field: 'Id', dataType: 'int', sequelizeType: 'INTEGER', allowNull: false, isPrimaryKey: true, isForeignKey: false },
        { name: 'Title', field: 'Title', dataType: 'nvarchar', sequelizeType: 'STRING', allowNull: false, isPrimaryKey: false, isForeignKey: false },
      ],
      associations: [],
    }
    : null),
}));

vi.mock('../../services/api-catalog/apiCatalogAdmin.service', () => ({ ApiCatalogAdminService: class {} }));
vi.mock('../../services/api-catalog/apiCatalogConnectionFamilies.service', () => ({ ApiCatalogConnectionFamiliesService: class {} }));

const item = {
  name: 'monthly',
  folder: 'reports',
  method: 'GET',
  path: '/api/reports/monthly',
  code: "const rows = await db.query('SELECT total FROM sales'); res.json(rows);",
  engineType: 'SANDBOX_JS',
  metadataJson: null,
};

const reply = (patch: Record<string, unknown> = {}) => JSON.stringify({
  summary: 'Returns the monthly sales total.',
  purpose: 'Use it for the finance summary of one month.',
  title: { en: 'Monthly total', fa: 'جمع ماهانه', ar: 'المجموع الشهري' },
  examples: { en: ['monthly total'], fa: ['جمع فروش این ماه چقدر است', 'گزارش ماهانه فروش'], ar: ['ما مجموع هذا الشهر'] },
  outputFields: { total: 'Sales total of the month, in rials.', invented: 'Not a field of this API.' },
  ...patch,
});

describe('POST /api/api-catalog/draft-description', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    const { mountApiCatalogRoutes } = await import('../api-catalog.routes');
    mountApiCatalogRoutes(app, { settingsPath: 'settings.json', aiChatRateLimiter: (_req, _res, next) => next() });
    app.use(errorMiddleware);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    processChat.mockReset();
  });

  const post = (roles: string, body: unknown) => fetch(`${baseUrl}/api/api-catalog/draft-description`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-test-roles': roles },
    body: JSON.stringify(body),
  });

  it('returns a valid draft with no problems, and saves nothing', async () => {
    processChat.mockResolvedValueOnce(`\`\`\`json\n${reply()}\n\`\`\``);
    const response = await post('DEVELOPER', { kind: 'server-function', item });
    expect(response.status).toBe(200);
    const body = await response.json() as { description: Record<string, unknown>; problems: unknown[]; target: Record<string, unknown> };
    expect(body.problems).toEqual([]);
    expect(body.target).toMatchObject({ operationId: 'fn.reports.monthly', method: 'GET', path: '/api/reports/monthly' });
    expect(body.description).toMatchObject({
      summary: 'Returns the monthly sales total.',
      title: { fa: 'جمع ماهانه' },
      outputFields: { total: 'Sales total of the month, in rials.' },
    });
    // A field the API does not return is dropped.
    expect(body.description.outputFields).not.toHaveProperty('invented');
    const [messages, modelId] = processChat.mock.calls[0] as unknown as [Array<{ content: string }>, string];
    expect(modelId).toBe('test-model');
    expect(messages[0]!.content).toContain('/api/reports/monthly');
    expect(insertManagedFunction).not.toHaveBeenCalled();
    expect(updateManagedFunction).not.toHaveBeenCalled();
  });

  it('keeps output fields the model names when the code scan found none', async () => {
    processChat.mockResolvedValueOnce(reply({ outputFields: { ok: 'True when it answered.' } }));
    const body = await (await post('ADMIN', { kind: 'server-function', item: { ...item, code: 'res.json({ ok: true });' } })).json() as {
      description: { outputFields?: Record<string, string> };
      problems: unknown[];
    };
    expect(body.description.outputFields).toEqual({ ok: 'True when it answered.' });
    expect(body.problems).toEqual([]);
  });

  it('drafts one Data API endpoint from the editor state', async () => {
    processChat.mockResolvedValueOnce(reply({ summary: 'Adds a customer.', fields: { Title: 'Customer display name.' }, outputFields: {} }));
    const response = await post('ADMIN', {
      kind: 'data-api',
      edgeModelId: 'model-customers',
      key: 'customers',
      label: 'Customers',
      operation: { id: 'op_create_ab12', method: 'POST', kind: 'create', pathPattern: '/api/customers/create', enabled: true },
    });
    expect(response.status).toBe(200);
    const body = await response.json() as { description: { fields?: Record<string, string> }; problems: unknown[]; target: { operationId: string; inputFields: string[] } };
    expect(body.target.operationId).toBe('data.customers.op_create_ab12');
    expect(body.target.inputFields).toContain('Title');
    expect(body.description.fields).toEqual({ Title: 'Customer display name.' });
    expect(body.problems).toEqual([]);
  });

  it('reports what an incomplete draft still lacks', async () => {
    processChat.mockResolvedValueOnce(reply({ summary: 'Returns the total. And more.', examples: { en: ['x'], fa: ['فقط یکی'], ar: [] } }));
    const response = await post('ADMIN', { kind: 'server-function', item });
    expect(response.status).toBe(200);
    const body = await response.json() as { problems: Array<{ problem: string }> };
    expect(body.problems.map((problem) => problem.problem)).toEqual([
      'summary is more than one sentence',
      'examples missing in ar',
      'fewer than two Persian examples',
    ]);
  });

  it('turns an unreadable reply into an empty draft with every problem listed', async () => {
    processChat.mockResolvedValueOnce('I cannot help with that.');
    const body = await (await post('ADMIN', { kind: 'server-function', item })).json() as { problems: unknown[] };
    expect(body.problems.length).toBeGreaterThan(5);
  });

  it('refuses a user who is not an admin or developer, without calling the model', async () => {
    const response = await post('USER', { kind: 'server-function', item });
    expect(response.status).toBe(403);
    expect(processChat).not.toHaveBeenCalled();
  });

  it('refuses a request without a known kind', async () => {
    const response = await post('ADMIN', { kind: 'other' });
    expect(response.status).toBe(400);
    expect(processChat).not.toHaveBeenCalled();
  });
});
