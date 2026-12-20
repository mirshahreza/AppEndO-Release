import http from 'http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DB_ENRICHMENT_SETTINGS } from '../../../shared/api/contracts/db-enrichment';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import { computeDbEnrichmentMetrics } from '../../services/db-enrichment/dbEnrichmentMetrics';
import { buildDbEnrichmentExport, getDbEnrichmentTranslationStatus } from '../../services/db-enrichment/dbEnrichmentExport';
import { assertAiAvailableForEnrichment } from '../../services/db-enrichment/dbEnrichmentService';
import { enqueueDbEnrichmentJob, requestJobCancel } from '../../domain/jobs/jobRepository';
import { HttpError } from '../../errors/HttpError';
import { editKnowledgeItem } from '../../services/db-enrichment/dbEnrichmentKnowledgeEdit';
import { buildReviewQueue, reviewQuestions } from '../../services/db-enrichment/dbEnrichmentReview';
import {
  editDomain,
  editTerm,
  listDomainsForApi,
  listTermsForApi,
  moveObjectToDomain,
} from '../../services/db-enrichment/dbEnrichmentOrganizeEdit';

const draftQuestionAnswer = vi.fn(async (_id: number, _modelId?: string) => 'The body column stores HTML content.');

vi.mock('../../middleware/builtInFunctionAccess.middleware', () => ({
  createBuiltInRouteGuard: () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));

vi.mock('../../services/db-enrichment/dbEnrichmentService', () => ({
  assertAiAvailableForEnrichment: vi.fn(),
  draftQuestionAnswer: (id: number, modelId?: string) => draftQuestionAnswer(id, modelId),
}));

vi.mock('../../services/db-enrichment/dbEnrichmentKnowledgeEdit', () => ({ editKnowledgeItem: vi.fn() }));
vi.mock('../../services/db-enrichment/dbEnrichmentReview', () => ({ buildReviewQueue: vi.fn(), reviewQuestions: vi.fn() }));
vi.mock('../../services/db-enrichment/dbEnrichmentOrganizeEdit', () => ({
  editDomain: vi.fn(),
  editTerm: vi.fn(),
  listDomainsForApi: vi.fn(),
  listTermsForApi: vi.fn(),
  moveObjectToDomain: vi.fn(),
}));
vi.mock('../../services/db-enrichment/dbEnrichmentMetrics', () => ({ computeDbEnrichmentMetrics: vi.fn() }));
vi.mock('../../services/db-enrichment/dbEnrichmentDocumentation', () => ({ buildDbEnrichmentDocumentation: vi.fn() }));
vi.mock('../../services/db-enrichment/dbEnrichmentExport', () => ({ buildDbEnrichmentExport: vi.fn(), getDbEnrichmentTranslationStatus: vi.fn() }));

vi.mock('../../domain/db-enrichment/dbEnrichmentItemRepository', () => ({
  listObjectSummaries: vi.fn(),
  getKnowledgeForObject: vi.fn(),
}));

vi.mock('../../services/data-sources.service', () => ({
  DataSourcesService: class {
    listSchemaCatalog = vi.fn(async () => ({ body: { catalog: { TABLE: ['orders'], VIEW: [], PROCEDURE: ['usp_close_order'], FUNCTION: [] } } }));
  },
}));

vi.mock('../../domain/jobs/jobRepository', () => ({
  enqueueDbEnrichmentJob: vi.fn(),
  requestJobCancel: vi.fn(),
}));

vi.mock('../../domain/db-enrichment/dbEnrichmentRepository', () => ({
  createRun: vi.fn(),
  appendRunLog: vi.fn(),
  attachJobToRun: vi.fn(),
  listRunsForDataSource: vi.fn(),
  listQuestions: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  answerQuestion: vi.fn(),
  getQuestion: vi.fn(),
  dismissQuestion: vi.fn(),
  getRunJob: vi.fn(),
  cancelRun: vi.fn(),
}));

describe('db-enrichment.routes', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    draftQuestionAnswer.mockClear();
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.auth = { userId: 5, email: 'admin@example.test', role: 'ADMIN', roles: ['ADMIN'] };
      next();
    });
    const { mountDbEnrichmentRoutes } = await import('../db-enrichment.routes');
    mountDbEnrichmentRoutes(app, { settingsPath: 'settings.json' });

    app.use('/api', (_req, res) => {
      res.status(404).json({ success: false, error: 'API route not found.' });
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        const port = typeof address === 'object' && address ? address.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('registers POST /api/db-enrichment/questions/:id/draft', async () => {
    const response = await fetch(`${baseUrl}/api/db-enrichment/questions/42/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelId: 'gpt-5.4' }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      draft: 'The body column stores HTML content.',
    });
    expect(draftQuestionAnswer).toHaveBeenCalledWith(42, 'gpt-5.4');
  });

  it('stops a running run through its job, and cancels a queued one at once', async () => {
    const stop = (id: number) => fetch(`${baseUrl}/api/db-enrichment/runs/${id}/stop`, { method: 'POST' });
    vi.mocked(dbEnrichmentRepository.getRunJob).mockResolvedValueOnce({ status: 'running', jobId: 9 });
    vi.mocked(requestJobCancel).mockResolvedValueOnce({ id: 9, status: 'running' } as never);
    let response = await stop(3);
    await expect(response.json()).resolves.toEqual({ success: true, status: 'stopping' });
    expect(requestJobCancel).toHaveBeenCalledWith(9);
    expect(dbEnrichmentRepository.cancelRun).not.toHaveBeenCalled();

    vi.mocked(dbEnrichmentRepository.getRunJob).mockResolvedValueOnce({ status: 'pending', jobId: 10 });
    vi.mocked(requestJobCancel).mockResolvedValueOnce({ id: 10, status: 'cancelled' } as never);
    response = await stop(4);
    await expect(response.json()).resolves.toEqual({ success: true, status: 'cancelled' });

    // A run whose job is no longer queued or running is cancelled here.
    vi.mocked(dbEnrichmentRepository.getRunJob).mockResolvedValueOnce({ status: 'running', jobId: 11 });
    vi.mocked(requestJobCancel).mockResolvedValueOnce(undefined);
    response = await stop(5);
    await expect(response.json()).resolves.toEqual({ success: true, status: 'cancelled' });
    expect(dbEnrichmentRepository.cancelRun).toHaveBeenCalledWith(5);
    expect(dbEnrichmentRepository.appendRunLog).toHaveBeenCalledWith(5, expect.stringContaining('Stopped'));
  });

  it('refuses to stop a run that is missing or already finished', async () => {
    vi.mocked(dbEnrichmentRepository.getRunJob).mockResolvedValueOnce(undefined);
    expect((await fetch(`${baseUrl}/api/db-enrichment/runs/6/stop`, { method: 'POST' })).status).toBe(404);
    vi.mocked(dbEnrichmentRepository.getRunJob).mockResolvedValueOnce({ status: 'completed', jobId: 12 });
    expect((await fetch(`${baseUrl}/api/db-enrichment/runs/7/stop`, { method: 'POST' })).status).toBe(409);
  });

  it('returns the stored metrics', async () => {
    vi.mocked(computeDbEnrichmentMetrics).mockResolvedValue({ dataSourceId: 'ds-1', readiness: 'draft', coverage: 0.4 } as never);
    const response = await fetch(`${baseUrl}/api/db-enrichment/metrics?dataSourceId=ds-1`);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ success: true, metrics: { readiness: 'draft', coverage: 0.4 } });
    expect(computeDbEnrichmentMetrics).toHaveBeenCalledWith('ds-1');
  });

  it('requires a data source for the metrics', async () => {
    const response = await fetch(`${baseUrl}/api/db-enrichment/metrics`);
    expect(response.status).toBe(400);
  });

  it('reads and saves the settings of a data source', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    const read = await fetch(`${baseUrl}/api/db-enrichment/settings?dataSourceId=ds-1`);
    await expect(read.json()).resolves.toMatchObject({ success: true, settings: { knowledgeLanguage: 'en', sendRowDataToModels: true } });

    const next = { ...DEFAULT_DB_ENRICHMENT_SETTINGS, sendRowDataToModels: false, allowedModelIds: ['gpt-cheap'] };
    const saved = await fetch(`${baseUrl}/api/db-enrichment/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataSourceId: 'ds-1', settings: next }),
    });
    expect(saved.status).toBe(200);
    expect(dbEnrichmentRepository.saveSettings).toHaveBeenCalledWith('ds-1', next, 5);
  });

  it('rejects settings with an invalid regular expression', async () => {
    const bad = {
      ...DEFAULT_DB_ENRICHMENT_SETTINGS,
      harvest: { ...DEFAULT_DB_ENRICHMENT_SETTINGS.harvest, outOfScopePatterns: ['(unclosed'] },
    };
    const response = await fetch(`${baseUrl}/api/db-enrichment/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataSourceId: 'ds-1', settings: bad }),
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining('(unclosed') });
  });

  it('lists objects and reads one object by type and name, dots included', async () => {
    vi.mocked(itemRepository.listObjectSummaries).mockResolvedValue([{ objectType: 'TABLE', objectName: 'orders' }] as never);
    vi.mocked(itemRepository.getKnowledgeForObject).mockResolvedValue({ objectType: 'TABLE', objectName: 'sales.orders' } as never);

    const list = await fetch(`${baseUrl}/api/db-enrichment/objects?dataSourceId=ds-1`);
    await expect(list.json()).resolves.toMatchObject({ success: true, items: [{ objectName: 'orders' }] });

    const detail = await fetch(`${baseUrl}/api/db-enrichment/objects/detail?dataSourceId=ds-1&objectType=table&objectName=sales.orders`);
    expect(detail.status).toBe(200);
    expect(itemRepository.getKnowledgeForObject).toHaveBeenCalledWith('ds-1', 'TABLE', 'sales.orders');
  });

  it('answers 404 for an object the knowledge does not hold', async () => {
    vi.mocked(itemRepository.getKnowledgeForObject).mockResolvedValue(undefined);
    const response = await fetch(`${baseUrl}/api/db-enrichment/objects/detail?dataSourceId=ds-1&objectType=VIEW&objectName=missing`);
    expect(response.status).toBe(404);
  });

  it('#112 Phase 4: downloads an export file with its name, language and untranslated count', async () => {
    vi.mocked(buildDbEnrichmentExport).mockResolvedValue({
      fileName: 'Main-DB-documentation-fa.docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      body: Buffer.from('PK-word'),
      language: 'fa',
      untranslated: 3,
    });
    const response = await fetch(`${baseUrl}/api/db-enrichment/export?dataSourceId=ds-1&format=word&language=fa`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('wordprocessingml');
    expect(response.headers.get('content-disposition')).toBe(
      `attachment; filename="Main-DB-documentation-fa.docx"; filename*=UTF-8''Main-DB-documentation-fa.docx`,
    );
    expect(response.headers.get('x-export-language')).toBe('fa');
    expect(response.headers.get('x-untranslated-count')).toBe('3');
    await expect(response.text()).resolves.toBe('PK-word');
    expect(buildDbEnrichmentExport).toHaveBeenCalledWith(expect.anything(), { dataSourceId: 'ds-1', format: 'word', language: 'fa' });
    expect((await fetch(`${baseUrl}/api/db-enrichment/export?dataSourceId=ds-1&format=pdf`)).status).toBe(400);
    expect((await fetch(`${baseUrl}/api/db-enrichment/export?dataSourceId=ds-1&format=html&language=de`)).status).toBe(400);
  });

  it('#112 Phase 4: reads the translation status and starts a translate run', async () => {
    vi.mocked(getDbEnrichmentTranslationStatus).mockResolvedValue({
      dataSourceId: 'ds-1', language: 'fa', knowledgeLanguage: 'en', total: 10, translated: 4, missingChars: 300,
    });
    const status = await fetch(`${baseUrl}/api/db-enrichment/export/translation?dataSourceId=ds-1&language=fa`);
    await expect(status.json()).resolves.toEqual({
      success: true,
      status: { dataSourceId: 'ds-1', language: 'fa', knowledgeLanguage: 'en', total: 10, translated: 4, missingChars: 300 },
    });
    expect((await fetch(`${baseUrl}/api/db-enrichment/export/translation?dataSourceId=ds-1`)).status).toBe(400);

    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(assertAiAvailableForEnrichment).mockReturnValue('gpt-cheap');
    vi.mocked(dbEnrichmentRepository.createRun).mockResolvedValue(16);
    vi.mocked(enqueueDbEnrichmentJob).mockResolvedValue(33);
    const started = await fetch(`${baseUrl}/api/db-enrichment/export/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataSourceId: 'ds-1', language: 'fa' }),
    });
    expect(started.status).toBe(201);
    await expect(started.json()).resolves.toEqual({ success: true, runId: 16, jobId: 33 });
    expect(dbEnrichmentRepository.createRun).toHaveBeenCalledWith(expect.objectContaining({ scope: 'TRANSLATE' }));
    expect(enqueueDbEnrichmentJob).toHaveBeenCalledWith(expect.objectContaining({ runId: 16, scope: 'TRANSLATE', language: 'fa' }));
    expect(dbEnrichmentRepository.appendRunLog).toHaveBeenCalledWith(16, 'Queued translating the documentation into "fa".');
  });

  it('starts a structure-only run when no model is available and none was picked', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(assertAiAvailableForEnrichment).mockImplementation(() => { throw new HttpError(503, 'AI is disabled.'); });
    vi.mocked(dbEnrichmentRepository.createRun).mockResolvedValue(9);
    vi.mocked(enqueueDbEnrichmentJob).mockResolvedValue(21);
    const response = await fetch(`${baseUrl}/api/db-enrichment/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataSourceId: 'ds-1', mode: 'full' }),
    });
    expect(response.status).toBe(201);
    expect(enqueueDbEnrichmentJob).toHaveBeenCalledWith(expect.objectContaining({ runId: 9, mode: 'full', modelId: undefined }));
  });

  it('refuses a picked model that is not allowed', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(assertAiAvailableForEnrichment).mockImplementation(() => { throw new HttpError(400, 'Not allowed.'); });
    const response = await fetch(`${baseUrl}/api/db-enrichment/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataSourceId: 'ds-1', modelId: 'blocked' }),
    });
    expect(response.status).toBe(400);
  });

  const send = (path: string, method: string, body: unknown) => fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  it('saves a person\'s description of one column and returns the object', async () => {
    vi.mocked(editKnowledgeItem).mockResolvedValue({ objectType: 'TABLE', objectName: 'orders' } as never);
    const body = { dataSourceId: 'ds-1', objectType: 'TABLE', objectName: 'orders', itemKind: 'COLUMN', itemName: 'state', action: 'describe', description: 'Shipping state.' };
    const response = await send('/api/db-enrichment/items', 'PATCH', body);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ success: true, item: { objectName: 'orders' } });
    expect(editKnowledgeItem).toHaveBeenCalledWith(expect.objectContaining({ itemName: 'state', description: 'Shipping state.' }), 5, expect.anything());
  });

  it('refuses an edit without a description, or a column edit without its name', async () => {
    vi.mocked(editKnowledgeItem).mockClear();
    const base = { dataSourceId: 'ds-1', objectType: 'TABLE', objectName: 'orders' };
    expect((await send('/api/db-enrichment/items', 'PATCH', { ...base, itemKind: 'COLUMN', itemName: 'state', action: 'describe' })).status).toBe(400);
    expect((await send('/api/db-enrichment/items', 'PATCH', { ...base, itemKind: 'COLUMN', action: 'verify' })).status).toBe(400);
    expect(editKnowledgeItem).not.toHaveBeenCalled();
  });

  it('describes one object again in a full run scoped to it', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(assertAiAvailableForEnrichment).mockReturnValue('gpt-cheap');
    vi.mocked(itemRepository.getKnowledgeForObject).mockResolvedValue({ objectType: 'PROCEDURE', objectName: 'usp_close_order', status: 'inferred' } as never);
    vi.mocked(dbEnrichmentRepository.createRun).mockResolvedValue(12);
    vi.mocked(enqueueDbEnrichmentJob).mockResolvedValue(30);
    const response = await send('/api/db-enrichment/objects/rerun', 'POST', { dataSourceId: 'ds-1', objectType: 'PROCEDURE', objectName: 'usp_close_order' });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ success: true, runId: 12, jobId: 30 });
    expect(dbEnrichmentRepository.createRun).toHaveBeenCalledWith(expect.objectContaining({ scope: 'TABLES', mode: 'full', tables: ['usp_close_order'], tablesTotal: 1 }));
    expect(enqueueDbEnrichmentJob).toHaveBeenCalledWith(expect.objectContaining({ runId: 12, scope: 'TABLES', tables: ['usp_close_order'], modelRequested: false }));
  });

  it('refuses to describe again an object it does not know or that is out of scope', async () => {
    vi.mocked(itemRepository.getKnowledgeForObject).mockResolvedValue(undefined);
    const body = { dataSourceId: 'ds-1', objectType: 'TABLE', objectName: 'tmp_x' };
    expect((await send('/api/db-enrichment/objects/rerun', 'POST', body)).status).toBe(404);
    vi.mocked(itemRepository.getKnowledgeForObject).mockResolvedValue({ objectType: 'TABLE', objectName: 'tmp_x', status: 'out-of-scope' } as never);
    expect((await send('/api/db-enrichment/objects/rerun', 'POST', body)).status).toBe(409);
  });

  it('reads the review queue of a data source', async () => {
    vi.mocked(buildReviewQueue).mockResolvedValue({ dataSourceId: 'ds-1', openQuestions: 0, groups: [] });
    const response = await send('/api/db-enrichment/review?dataSourceId=ds-1', 'GET', undefined);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true, queue: { dataSourceId: 'ds-1', openQuestions: 0, groups: [] } });
    expect((await send('/api/db-enrichment/review', 'GET', undefined)).status).toBe(400);
  });

  it('acts on review questions, and a retry starts a full run scoped to their objects', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(assertAiAvailableForEnrichment).mockReturnValue('gpt-cheap');
    vi.mocked(dbEnrichmentRepository.createRun).mockResolvedValue(14);
    vi.mocked(enqueueDbEnrichmentJob).mockResolvedValue(31);
    vi.mocked(reviewQuestions).mockImplementation(async (_input, deps) => {
      const { runId } = await deps.startRun({ dataSourceId: 'ds-1', tables: ['orders'] });
      return { done: 1, skipped: [], propagated: 0, runId };
    });
    const body = { dataSourceId: 'ds-1', questionIds: [3], action: 'retry', hint: 'ERP codes.' };
    const response = await send('/api/db-enrichment/review', 'POST', body);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true, result: { done: 1, skipped: [], propagated: 0, runId: 14 } });
    expect(reviewQuestions).toHaveBeenCalledWith(body, expect.objectContaining({ userId: 5 }));
    expect(dbEnrichmentRepository.createRun).toHaveBeenCalledWith(expect.objectContaining({ scope: 'TABLES', mode: 'full', tables: ['orders'] }));
  });

  it('refuses a review action without what it needs', async () => {
    vi.mocked(reviewQuestions).mockClear();
    const response = await send('/api/db-enrichment/review', 'POST', { dataSourceId: 'ds-1', questionIds: [3], action: 'answer' });
    expect(response.status).toBe(400);
    expect(reviewQuestions).not.toHaveBeenCalled();
  });

  it('#112 Phase 4: reads the domains and the glossary of a data source', async () => {
    vi.mocked(listDomainsForApi).mockResolvedValue([]);
    vi.mocked(listTermsForApi).mockResolvedValue([]);
    await expect((await send('/api/db-enrichment/domains?dataSourceId=ds-1', 'GET', undefined)).json()).resolves.toEqual({ success: true, domains: [] });
    await expect((await send('/api/db-enrichment/glossary?dataSourceId=ds-1', 'GET', undefined)).json()).resolves.toEqual({ success: true, terms: [] });
    expect(listDomainsForApi).toHaveBeenCalledWith('ds-1');
    expect((await send('/api/db-enrichment/glossary', 'GET', undefined)).status).toBe(400);
  });

  it('#112 Phase 4: edits a domain, moves an object and edits a term as the signed-in user', async () => {
    vi.mocked(editDomain).mockResolvedValue({ id: 1 } as never);
    vi.mocked(moveObjectToDomain).mockResolvedValue({ id: 2 } as never);
    vi.mocked(editTerm).mockResolvedValue({ id: 3 } as never);
    const domainBody = { dataSourceId: 'ds-1', id: 1, name: 'Sales' };
    const moveBody = { dataSourceId: 'ds-1', objectType: 'TABLE', objectName: 'orders', domainKey: 'sales' };
    const termBody = { dataSourceId: 'ds-1', term: 'SKU', definition: 'Stock keeping unit.' };
    await expect((await send('/api/db-enrichment/domains', 'PATCH', domainBody)).json()).resolves.toEqual({ success: true, domain: { id: 1 } });
    await expect((await send('/api/db-enrichment/domains/move', 'POST', moveBody)).json()).resolves.toEqual({ success: true, domain: { id: 2 } });
    await expect((await send('/api/db-enrichment/glossary', 'POST', termBody)).json()).resolves.toEqual({ success: true, term: { id: 3 } });
    expect(editDomain).toHaveBeenCalledWith(domainBody, 5, expect.anything());
    expect(moveObjectToDomain).toHaveBeenCalledWith(moveBody, 5, expect.anything());
    expect(editTerm).toHaveBeenCalledWith(termBody, 5, expect.anything());
    vi.mocked(editTerm).mockRejectedValueOnce(new HttpError(409, 'The glossary already has that term.'));
    expect((await send('/api/db-enrichment/glossary', 'POST', termBody)).status).toBe(409);
  });

  it('#112 Phase 4: starts an organize run (domains and glossary only)', async () => {
    vi.mocked(dbEnrichmentRepository.getSettings).mockResolvedValue(DEFAULT_DB_ENRICHMENT_SETTINGS);
    vi.mocked(assertAiAvailableForEnrichment).mockReturnValue('gpt-cheap');
    vi.mocked(dbEnrichmentRepository.createRun).mockResolvedValue(15);
    vi.mocked(enqueueDbEnrichmentJob).mockResolvedValue(32);
    const response = await send('/api/db-enrichment/organize', 'POST', { dataSourceId: 'ds-1' });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({ success: true, runId: 15, jobId: 32 });
    expect(dbEnrichmentRepository.createRun).toHaveBeenCalledWith(expect.objectContaining({ scope: 'ORGANIZE', mode: 'incremental' }));
    expect(enqueueDbEnrichmentJob).toHaveBeenCalledWith(expect.objectContaining({ runId: 15, scope: 'ORGANIZE' }));
    expect(dbEnrichmentRepository.appendRunLog).toHaveBeenCalledWith(15, 'Queued grouping into domains and gathering the glossary.');
    expect((await send('/api/db-enrichment/organize', 'POST', { dataSourceId: 'ds-1', extra: 1 })).status).toBe(400);
  });

  it('answers one question through the review loop', async () => {
    vi.mocked(dbEnrichmentRepository.getQuestion).mockResolvedValue({ id: 8, dataSourceId: 'ds-1', status: 'answered' } as never);
    vi.mocked(reviewQuestions).mockResolvedValue({ done: 1, skipped: [], propagated: 2, runId: null });
    const response = await send('/api/db-enrichment/questions/8', 'PATCH', { answer: 'Order state.' });
    expect(response.status).toBe(200);
    expect(reviewQuestions).toHaveBeenCalledWith(
      { dataSourceId: 'ds-1', questionIds: [8], action: 'answer', answer: 'Order state.' },
      expect.objectContaining({ userId: 5 }),
    );
  });
});
