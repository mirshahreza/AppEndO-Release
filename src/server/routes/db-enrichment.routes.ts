import { Router, type Express, type Request, type Response } from 'express';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';
import { DataSourcesService } from '../services/data-sources.service';
import { HttpError, isHttpError } from '../errors/HttpError';
import { asyncHandler } from '../utils/asyncHandler';
import { toActorContext } from '../utils/requestContext';
import type { EdgeDbQueryFn } from '../services/server-function.service';
import {
  assertAiAvailableForEnrichment,
  draftQuestionAnswer,
  needsDescription,
  readDbEnrichmentRunUsage,
} from '../services/db-enrichment/dbEnrichmentService';
import { estimateDbEnrichmentRun } from '../services/db-enrichment/dbEnrichmentEstimate';
import { editKnowledgeItem } from '../services/db-enrichment/dbEnrichmentKnowledgeEdit';
import { buildReviewQueue, reviewQuestions } from '../services/db-enrichment/dbEnrichmentReview';
import {
  editDomain,
  editTerm,
  listDomainsForApi,
  listTermsForApi,
  moveObjectToDomain,
} from '../services/db-enrichment/dbEnrichmentOrganizeEdit';
import { buildDbEnrichmentDocumentation } from '../services/db-enrichment/dbEnrichmentDocumentation';
import { buildDbEnrichmentExport, getDbEnrichmentTranslationStatus } from '../services/db-enrichment/dbEnrichmentExport';
import { getDbEnrichmentIndexStatus, searchDbEnrichmentIndex } from '../services/db-enrichment/dbEnrichmentIndex';
import { computeDbEnrichmentMetrics } from '../services/db-enrichment/dbEnrichmentMetrics';
import { approveQuerySuggestion, rejectQuerySuggestion } from '../services/db-enrichment/dbEnrichmentQuerySuggestions';
import * as querySuggestionRepository from '../domain/db-enrichment/dbEnrichmentQuerySuggestionRepository';
import { getVerifiedQueriesService } from '../services/api-catalog/verifiedQueries.service';
import { toFunctionDocAccessPrincipal } from '../utils/functionDocAccess';
import { enqueueDbEnrichmentJob, requestJobCancel } from '../domain/jobs/jobRepository';
import * as dbEnrichmentRepository from '../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../domain/db-enrichment/dbEnrichmentItemRepository';
import {
  editDbEnrichmentItemInputSchema,
  estimateDbEnrichmentInputSchema,
  organizeDbEnrichmentInputSchema,
  indexDbEnrichmentInputSchema,
  dbEnrichmentIndexKindSchema,
  dbEnrichmentExportQuerySchema,
  dbEnrichmentKnowledgeLanguageSchema,
  translateDbEnrichmentInputSchema,
  rerunDbEnrichmentObjectInputSchema,
  reviewDbEnrichmentQuestionsInputSchema,
  triggerDbEnrichmentInputSchema,
  type DbEnrichmentRunLimits,
  type TriggerDbEnrichmentInput,
  answerDbEnrichmentQuestionInputSchema,
  draftDbEnrichmentQuestionInputSchema,
  dbEnrichmentObjectTypeSchema,
  dbEnrichmentQuestionStatusSchema,
  dbEnrichmentSettingsSchema,
  dbEnrichmentSuggestionStatusSchema,
  approveDbEnrichmentSuggestionInputSchema,
  rejectDbEnrichmentSuggestionInputSchema,
  type DbEnrichmentSettings,
} from '../../shared/api/contracts/db-enrichment';

const requireDataSourceId = (value: unknown): string => {
  const dataSourceId = String(value || '').trim();
  if (!dataSourceId) {
    throw new HttpError(400, 'dataSourceId is required.');
  }
  return dataSourceId;
};

/** Every regular expression in the settings must compile; an admin typo is a 400, not a silent skip. */
const invalidSettingsPattern = (settings: DbEnrichmentSettings): string | null => {
  const patterns = [...settings.harvest.outOfScopePatterns, settings.describe.selfDescribingTypePattern].filter(Boolean);
  for (const pattern of patterns) {
    try {
      new RegExp(pattern, 'i');
    } catch {
      return pattern;
    }
  }
  return null;
};

/** A file name made of safe characters only. */
/** Content-Disposition for a download: an ASCII fallback name and the UTF-8 name. */
const attachmentHeader = (fileName: string): string => {
  const ascii = fileName.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'documentation';
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
};

const httpErrorAsJson = {
  onError: (error: unknown, _req: Request, res: Response): boolean => {
    if (isHttpError(error)) {
      res.status(error.statusCode).json({ success: false, error: error.message });
      return true;
    }
    return false;
  },
};

type DbEnrichmentRoutesDeps = {
  settingsPath: string;
  edgeDbQuery?: EdgeDbQueryFn;
};

export const mountDbEnrichmentRoutes = (app: Express, deps: DbEnrichmentRoutesDeps): void => {
  const routeGuard = createBuiltInRouteGuard('ADMIN');
  const dataSourcesService = new DataSourcesService({ settingsPath: deps.settingsPath, edgeDbQuery: deps.edgeDbQuery });
  const router = Router();

  /** The model a run or an estimate would use; a model the operator picked must exist and be allowed. */
  const resolveRunModel = (requested: string | undefined, settings: DbEnrichmentSettings): string | undefined => {
    try {
      return assertAiAvailableForEnrichment(requested, settings.allowedModelIds);
    } catch (error) {
      if (requested || !isHttpError(error) || error.statusCode !== 503) throw error;
      return undefined;
    }
  };

  const hasLimit = (limits: DbEnrichmentRunLimits | null | undefined): limits is DbEnrichmentRunLimits => Boolean(
    limits && (limits.maxTokens !== null || limits.maxCost !== null || limits.maxMinutes !== null),
  );

  /** Creates a run and queues its job; a resume passes the paused runs it continues. */
  const startRun = async (
    input: Omit<TriggerDbEnrichmentInput, 'scope'> & {
      mode: 'incremental' | 'full';
      scope: 'FULL' | 'TABLES' | 'ORGANIZE' | 'TRANSLATE' | 'INDEX';
      language?: 'en' | 'fa' | 'ar';
    },
    userId: number | null | undefined,
    resumeOf: number[] = [],
  ): Promise<{ runId: number; jobId: number }> => {
    // #112 — a run with no usable model still harvests and profiles (its resource status says why the
    // model stage was skipped).
    const settings = await dbEnrichmentRepository.getSettings(input.dataSourceId);
    const modelId = resolveRunModel(input.modelId, settings);
    const limits = hasLimit(input.limits) ? input.limits : hasLimit(settings.limits) ? settings.limits : null;

    const catalog = (await dataSourcesService.listSchemaCatalog(input.dataSourceId)).body.catalog;
    const allNames = [...catalog.TABLE, ...catalog.VIEW];
    // A scoped run may name a procedure or function too (describing one object again).
    const scopedNames = new Set([...allNames, ...catalog.PROCEDURE, ...catalog.FUNCTION]);
    const tablesTotal = input.scope === 'TABLES' && input.tables
      ? input.tables.filter((name) => scopedNames.has(name)).length
      : allNames.length;

    const runId = await dbEnrichmentRepository.createRun({
      dataSourceId: input.dataSourceId,
      scope: input.scope,
      mode: input.mode,
      tables: input.tables,
      modelId,
      tablesTotal,
      createdBy: userId,
      limits,
      resumedFromRunId: resumeOf[0] ?? null,
    });
    await dbEnrichmentRepository.appendRunLog(
      runId,
      resumeOf.length > 0
        ? `Queued to resume run #${resumeOf[0]}.`
        : input.scope === 'ORGANIZE'
          ? 'Queued grouping into domains and gathering the glossary.'
          : input.scope === 'INDEX'
          ? 'Queued bringing the search index up to date.'
          : input.scope === 'TRANSLATE'
          ? `Queued translating the documentation into "${input.language ?? ''}".`
          : modelId
          ? `Queued ${input.mode} enrichment of ${tablesTotal} table(s)/view(s).`
          : `Queued ${input.mode} harvest of ${tablesTotal} table(s)/view(s) without a model: structure and profile only.`,
    );

    const jobId = await enqueueDbEnrichmentJob({
      runId,
      dataSourceId: input.dataSourceId,
      scope: input.scope,
      mode: input.mode,
      tables: input.tables,
      modelId,
      modelRequested: Boolean(input.modelId),
      ...(limits ? { limits } : {}),
      resumeOfRunIds: resumeOf,
      ...(input.language ? { language: input.language } : {}),
      createdBy: userId,
    });
    await dbEnrichmentRepository.attachJobToRun(runId, jobId);
    return { runId, jobId };
  };

  router.post('/runs', asyncHandler(async (req, res) => {
    const parsed = triggerDbEnrichmentInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid enrichment trigger payload.');
    }
    const { runId, jobId } = await startRun(parsed.data, toActorContext(req, true).userId);
    res.status(201).json({ success: true, runId, jobId });
  }, 'Failed to start DB enrichment.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return true;
      }
      return false;
    },
  }));

  router.get('/runs', asyncHandler(async (req, res) => {
    const dataSourceId = String(req.query.dataSourceId || '').trim();
    if (!dataSourceId) {
      throw new HttpError(400, 'dataSourceId is required.');
    }
    const runs = await dbEnrichmentRepository.decorateRuns(
      await dbEnrichmentRepository.listRunsForDataSource(dataSourceId),
      readDbEnrichmentRunUsage,
    );
    res.json({ success: true, items: runs });
  }, 'Failed to list DB enrichment runs.'));

  // #112 Phase 2 — a paused run continues in a new run that skips what the paused one finished.
  router.post('/runs/:id(\\d+)/resume', asyncHandler(async (req, res) => {
    const paused = await dbEnrichmentRepository.getResumableRun(Number(req.params.id));
    if (!paused) throw new HttpError(404, 'Run not found.');
    if (paused.status !== 'paused') throw new HttpError(409, 'Only a paused run can be resumed.');
    if (paused.resumedByRunId) throw new HttpError(409, `Run #${paused.id} was already resumed by run #${paused.resumedByRunId}.`);
    const { runId, jobId } = await startRun({
      dataSourceId: paused.dataSourceId,
      scope: paused.scope,
      mode: paused.mode,
      ...(paused.tables ? { tables: paused.tables } : {}),
      ...(paused.limits ? { limits: paused.limits } : {}),
    }, toActorContext(req, true).userId, paused.chain);
    res.status(201).json({ success: true, runId, jobId });
  }, 'Failed to resume DB enrichment.', httpErrorAsJson));

  // #112 — stops a queued or running run: its job is cancelled, and the run stops at the next stage
  // or object, keeping what it wrote.
  router.post('/runs/:id(\\d+)/stop', asyncHandler(async (req, res) => {
    const runId = Number(req.params.id);
    const run = await dbEnrichmentRepository.getRunJob(runId);
    if (!run) throw new HttpError(404, 'Run not found.');
    if (run.status !== 'pending' && run.status !== 'running') throw new HttpError(409, 'Only a queued or running run can be stopped.');
    const job = run.jobId ? await requestJobCancel(run.jobId) : undefined;
    // A run whose job is gone, or no longer queued or running, is cancelled here.
    if (!job) {
      await dbEnrichmentRepository.cancelRun(runId);
      await dbEnrichmentRepository.appendRunLog(runId, 'Stopped: the run had no queued or running job; what it wrote before stays.');
    }
    const stopped = !job || job.status === 'cancelled';
    res.json({ success: true, status: stopped ? 'cancelled' : 'stopping' });
  }, 'Failed to stop DB enrichment.', httpErrorAsJson));

  // #112 Phase 2 — what a run would cost before it starts.
  router.get('/estimate', asyncHandler(async (req, res) => {
    const query = (name: string): string | undefined => {
      const value = typeof req.query[name] === 'string' ? String(req.query[name]).trim() : '';
      return value || undefined;
    };
    const tables = query('tables')?.split(',').map((name) => name.trim()).filter(Boolean);
    const parsed = estimateDbEnrichmentInputSchema.safeParse({
      dataSourceId: query('dataSourceId') ?? '',
      ...(query('scope') ? { scope: query('scope') } : {}),
      ...(query('mode') ? { mode: query('mode') } : {}),
      ...(tables?.length ? { tables } : {}),
      ...(query('modelId') ? { modelId: query('modelId') } : {}),
    });
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid estimate payload.');
    }
    const settings = await dbEnrichmentRepository.getSettings(parsed.data.dataSourceId);
    const modelId = resolveRunModel(parsed.data.modelId, settings) ?? null;
    const items = await itemRepository.listItemsForDataSource(parsed.data.dataSourceId, { kinds: ['OBJECT', 'COLUMN', 'PARAMETER'] });
    let catalogObjects = 0;
    if (!items.some((item) => item.itemKind === 'OBJECT')) {
      const catalog = (await dataSourcesService.listSchemaCatalog(parsed.data.dataSourceId)).body.catalog;
      catalogObjects = catalog.TABLE.length + catalog.VIEW.length;
    }
    const runs = await dbEnrichmentRepository.decorateRuns(
      await dbEnrichmentRepository.listRunsForDataSource(parsed.data.dataSourceId),
      readDbEnrichmentRunUsage,
    );
    const estimate = estimateDbEnrichmentRun({
      request: parsed.data,
      settings,
      modelId,
      items,
      catalogObjects,
      runs,
      needsDescription,
    });
    res.json({ success: true, estimate });
  }, 'Failed to estimate DB enrichment.', httpErrorAsJson));

  router.get('/metrics', asyncHandler(async (req, res) => {
    const dataSourceId = requireDataSourceId(req.query.dataSourceId);
    // Metrics come from the stored knowledge only: never introspect the live schema here.
    const metrics = await computeDbEnrichmentMetrics(dataSourceId);
    res.json({ success: true, metrics });
  }, 'Failed to load DB enrichment metrics.', httpErrorAsJson));

  router.get('/settings', asyncHandler(async (req, res) => {
    const dataSourceId = requireDataSourceId(req.query.dataSourceId);
    const settings = await dbEnrichmentRepository.getSettings(dataSourceId);
    res.json({ success: true, settings });
  }, 'Failed to load DB enrichment settings.', httpErrorAsJson));

  router.put('/settings', asyncHandler(async (req, res) => {
    const dataSourceId = requireDataSourceId(req.body?.dataSourceId);
    const parsed = dbEnrichmentSettingsSchema.safeParse(req.body?.settings);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new HttpError(400, issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid DB enrichment settings.');
    }
    const badPattern = invalidSettingsPattern(parsed.data);
    if (badPattern) {
      throw new HttpError(400, `Invalid regular expression: ${badPattern}`);
    }
    const actor = toActorContext(req, true);
    await dbEnrichmentRepository.saveSettings(dataSourceId, parsed.data, actor.userId);
    res.json({ success: true, settings: parsed.data });
  }, 'Failed to save DB enrichment settings.', httpErrorAsJson));

  router.get('/objects', asyncHandler(async (req, res) => {
    const dataSourceId = requireDataSourceId(req.query.dataSourceId);
    const items = await itemRepository.listObjectSummaries(dataSourceId);
    res.json({ success: true, items });
  }, 'Failed to list DB enrichment objects.', httpErrorAsJson));

  // Object names may hold dots, so they travel in the query string, not the path.
  router.get('/objects/detail', asyncHandler(async (req, res) => {
    const dataSourceId = requireDataSourceId(req.query.dataSourceId);
    const objectType = dbEnrichmentObjectTypeSchema.safeParse(String(req.query.objectType || '').trim().toUpperCase());
    const objectName = String(req.query.objectName || '').trim();
    if (!objectType.success || !objectName) {
      throw new HttpError(400, 'objectType and objectName are required.');
    }
    const item = await itemRepository.getKnowledgeForObject(dataSourceId, objectType.data, objectName);
    if (!item) {
      throw new HttpError(404, 'Object not found in the stored knowledge. Run an enrichment first.');
    }
    res.json({ success: true, item });
  }, 'Failed to load DB enrichment object.', httpErrorAsJson));

  // #112 Phase 2 — a person writes or confirms one piece of knowledge from the Explorer.
  router.patch('/items', asyncHandler(async (req, res) => {
    const parsed = editDbEnrichmentItemInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid knowledge edit.');
    }
    const item = await editKnowledgeItem(parsed.data, toActorContext(req, true).userId ?? null, req);
    res.json({ success: true, item });
  }, 'Failed to save DB enrichment knowledge.', httpErrorAsJson));

  // #112 Phase 2 — describe one object again: a full run scoped to it (human and confirmed text stay).
  router.post('/objects/rerun', asyncHandler(async (req, res) => {
    const parsed = rerunDbEnrichmentObjectInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid re-run payload.');
    }
    const { dataSourceId, objectType, objectName, modelId } = parsed.data;
    const known = await itemRepository.getKnowledgeForObject(dataSourceId, objectType, objectName);
    if (!known) throw new HttpError(404, 'Object not found in the stored knowledge. Run an enrichment first.');
    if (known.status === 'out-of-scope') throw new HttpError(409, 'The object is out of scope in the settings.');
    const { runId, jobId } = await startRun({
      dataSourceId,
      scope: 'TABLES',
      mode: 'full',
      tables: [objectName],
      ...(modelId ? { modelId } : {}),
    }, toActorContext(req, true).userId);
    res.status(201).json({ success: true, runId, jobId });
  }, 'Failed to describe the object again.', httpErrorAsJson));

  // #112 Phase 3 — the review queue: open questions, the most worth a person's time first, similar ones grouped.
  router.get('/review', asyncHandler(async (req, res) => {
    const queue = await buildReviewQueue(requireDataSourceId(req.query.dataSourceId));
    res.json({ success: true, queue });
  }, 'Failed to read the DB enrichment review queue.', httpErrorAsJson));

  // #112 Phase 3 — answer, confirm, try again with a hint, put out of scope or dismiss review questions.
  router.post('/review', asyncHandler(async (req, res) => {
    const parsed = reviewDbEnrichmentQuestionsInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid review payload.');
    }
    const userId = toActorContext(req, true).userId ?? null;
    const result = await reviewQuestions(parsed.data, {
      userId,
      req,
      startRun: (run) => startRun({ ...run, scope: 'TABLES', mode: 'full' }, userId),
    });
    res.json({ success: true, result });
  }, 'Failed to review DB enrichment questions.', httpErrorAsJson));

  // #112 Phase 4 — business domains and the glossary.
  router.get('/domains', asyncHandler(async (req, res) => {
    const domains = await listDomainsForApi(requireDataSourceId(req.query.dataSourceId));
    res.json({ success: true, domains });
  }, 'Failed to read the DB enrichment domains.', httpErrorAsJson));

  router.patch('/domains', asyncHandler(async (req, res) => {
    const domain = await editDomain(req.body || {}, toActorContext(req, true).userId ?? null, req);
    res.json({ success: true, domain });
  }, 'Failed to save the DB enrichment domain.', httpErrorAsJson));

  router.post('/domains/move', asyncHandler(async (req, res) => {
    const domain = await moveObjectToDomain(req.body || {}, toActorContext(req, true).userId ?? null, req);
    res.json({ success: true, domain });
  }, 'Failed to move the object to the domain.', httpErrorAsJson));

  router.get('/glossary', asyncHandler(async (req, res) => {
    const terms = await listTermsForApi(requireDataSourceId(req.query.dataSourceId));
    res.json({ success: true, terms });
  }, 'Failed to read the DB enrichment glossary.', httpErrorAsJson));

  router.post('/glossary', asyncHandler(async (req, res) => {
    const term = await editTerm(req.body || {}, toActorContext(req, true).userId ?? null, req);
    res.json({ success: true, term });
  }, 'Failed to save the glossary term.', httpErrorAsJson));

  // Group into domains and gather the glossary again, without describing anything.
  router.post('/organize', asyncHandler(async (req, res) => {
    const parsed = organizeDbEnrichmentInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid organize payload.');
    }
    const { dataSourceId, modelId } = parsed.data;
    const { runId, jobId } = await startRun({
      dataSourceId,
      scope: 'ORGANIZE',
      mode: 'incremental',
      ...(modelId ? { modelId } : {}),
    }, toActorContext(req, true).userId);
    res.status(201).json({ success: true, runId, jobId });
  }, 'Failed to start grouping into domains.', httpErrorAsJson));

  // #112 Phase 5 — the search index of the knowledge: its state, a rebuild, and a search.
  router.get('/index', asyncHandler(async (req, res) => {
    const status = await getDbEnrichmentIndexStatus(requireDataSourceId(req.query.dataSourceId));
    res.json({ success: true, status });
  }, 'Failed to read the DB enrichment search index.', httpErrorAsJson));

  router.post('/index', asyncHandler(async (req, res) => {
    const parsed = indexDbEnrichmentInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid index payload.');
    }
    const { runId, jobId } = await startRun({ dataSourceId: parsed.data.dataSourceId, scope: 'INDEX', mode: 'incremental' }, toActorContext(req, true).userId);
    res.status(201).json({ success: true, runId, jobId });
  }, 'Failed to start updating the search index.', httpErrorAsJson));

  // #112 Phase 6c — verified-query suggestions from the query log: list, approve (saves a verified query), reject.
  router.get('/query-suggestions', asyncHandler(async (req, res) => {
    const dataSourceId = requireDataSourceId(req.query.dataSourceId);
    const status = req.query.status === undefined ? 'pending' : dbEnrichmentSuggestionStatusSchema.safeParse(req.query.status);
    if (typeof status !== 'string' && !status.success) throw new HttpError(400, 'status must be pending, approved or rejected.');
    const suggestions = await querySuggestionRepository.listQuerySuggestions(dataSourceId, typeof status === 'string' ? status : status.data);
    res.json({ success: true, suggestions });
  }, 'Failed to read the verified-query suggestions.', httpErrorAsJson));

  router.post('/query-suggestions/approve', asyncHandler(async (req, res) => {
    const parsed = approveDbEnrichmentSuggestionInputSchema.safeParse(req.body || {});
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid approval.');
    const userId = toActorContext(req, true).userId ?? null;
    const result = await approveQuerySuggestion(parsed.data, userId, {
      saveVerifiedQuery: async (input) => {
        if (!userId) throw new HttpError(401, 'Missing authenticated actor.');
        return getVerifiedQueriesService().save(
          { questionText: input.questionText, culture: 'us', answerKind: 'sql', dataSourceId: input.dataSourceId, sql: input.sql },
          { userId, principal: toFunctionDocAccessPrincipal(req) },
        );
      },
    });
    res.json({ success: true, ...result });
  }, 'Failed to approve the verified-query suggestion.', httpErrorAsJson));

  router.post('/query-suggestions/reject', asyncHandler(async (req, res) => {
    const parsed = rejectDbEnrichmentSuggestionInputSchema.safeParse(req.body || {});
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid rejection.');
    await rejectQuerySuggestion(parsed.data.dataSourceId, parsed.data.id, toActorContext(req, true).userId ?? null);
    res.json({ success: true });
  }, 'Failed to reject the verified-query suggestion.', httpErrorAsJson));

  router.get('/search', asyncHandler(async (req, res) => {
    const rawKinds = typeof req.query.kinds === 'string' && req.query.kinds.trim() ? req.query.kinds.split(',') : undefined;
    const kinds = rawKinds?.map((kind) => {
      const parsed = dbEnrichmentIndexKindSchema.safeParse(kind.trim());
      if (!parsed.success) throw new HttpError(400, 'kinds must be object, column or term.');
      return parsed.data;
    });
    const result = await searchDbEnrichmentIndex({
      dataSourceId: requireDataSourceId(req.query.dataSourceId),
      q: String(req.query.q ?? ''),
      ...(req.query.limit ? { limit: Number(req.query.limit) } : {}),
      ...(kinds ? { kinds } : {}),
    });
    res.json({ success: true, ...result });
  }, 'Failed to search the DB enrichment knowledge.', httpErrorAsJson));

  // #112 Phase 4 — one export file (Word, Markdown zip or HTML) in the knowledge language or, from the
  // translations already gathered, another one.
  router.get('/export', asyncHandler(async (req, res) => {
    const parsed = dbEnrichmentExportQuerySchema.safeParse({
      dataSourceId: req.query.dataSourceId,
      format: req.query.format,
      ...(req.query.language ? { language: req.query.language } : {}),
    });
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid export query.');
    }
    const file = await buildDbEnrichmentExport(dataSourcesService, parsed.data);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', attachmentHeader(file.fileName));
    res.setHeader('X-Export-Language', file.language);
    res.setHeader('X-Untranslated-Count', String(file.untranslated));
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, X-Export-Language, X-Untranslated-Count');
    res.status(200).send(file.body);
  }, 'Failed to export DB enrichment documentation.', httpErrorAsJson));

  router.get('/export/translation', asyncHandler(async (req, res) => {
    const dataSourceId = requireDataSourceId(req.query.dataSourceId);
    const language = dbEnrichmentKnowledgeLanguageSchema.safeParse(req.query.language);
    if (!language.success) {
      throw new HttpError(400, 'language must be en, fa or ar.');
    }
    const status = await getDbEnrichmentTranslationStatus(dataSourcesService, dataSourceId, language.data);
    res.json({ success: true, status });
  }, 'Failed to read the translation status.', httpErrorAsJson));

  router.post('/export/translate', asyncHandler(async (req, res) => {
    const parsed = translateDbEnrichmentInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid translate payload.');
    }
    const { dataSourceId, language, modelId } = parsed.data;
    const { runId, jobId } = await startRun({
      dataSourceId,
      scope: 'TRANSLATE',
      mode: 'incremental',
      language,
      ...(modelId ? { modelId } : {}),
    }, toActorContext(req, true).userId);
    res.status(201).json({ success: true, runId, jobId });
  }, 'Failed to start translating the documentation.', httpErrorAsJson));

  router.get('/documentation', asyncHandler(async (req, res) => {
    const dataSourceId = String(req.query.dataSourceId || '').trim();
    if (!dataSourceId) {
      throw new HttpError(400, 'dataSourceId is required.');
    }
    const documentation = await buildDbEnrichmentDocumentation(dataSourcesService, dataSourceId);
    res.json({ success: true, documentation });
  }, 'Failed to build DB enrichment documentation.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return true;
      }
      return false;
    },
  }));

  router.get('/questions', asyncHandler(async (req, res) => {
    const dataSourceId = req.query.dataSourceId ? String(req.query.dataSourceId).trim() : undefined;
    const rawStatus = req.query.status ? String(req.query.status).trim() : '';
    const statusParsed = rawStatus && rawStatus !== 'all' ? dbEnrichmentQuestionStatusSchema.safeParse(rawStatus) : undefined;
    if (statusParsed && !statusParsed.success) {
      throw new HttpError(400, 'Invalid status filter.');
    }
    const items = await dbEnrichmentRepository.listQuestions(dataSourceId, statusParsed?.data);
    res.json({ success: true, items });
  }, 'Failed to list DB enrichment questions.'));

  // Express 4 skips path segments containing a dot unless the param pattern allows it.
  router.post('/questions/:id([^/]+)/draft', asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      throw new HttpError(400, 'Invalid question id.');
    }
    const parsed = draftDbEnrichmentQuestionInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid draft payload.');
    }
    const draft = await draftQuestionAnswer(id, parsed.data.modelId);
    res.json({ success: true, draft });
  }, 'Failed to draft a DB enrichment answer.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return true;
      }
      return false;
    },
  }));

  router.patch('/questions/:id([^/]+)', asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      throw new HttpError(400, 'Invalid question id.');
    }
    const parsed = answerDbEnrichmentQuestionInputSchema.safeParse(req.body || {});
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid answer payload.');
    }
    const actor = toActorContext(req, true);
    const existing = await dbEnrichmentRepository.getQuestion(id);
    if (!existing) {
      throw new HttpError(404, 'Question not found.');
    }
    // The review loop answers it: the answer is a record event and travels to objects built on it.
    await reviewQuestions(
      { dataSourceId: existing.dataSourceId, questionIds: [id], action: 'answer', answer: parsed.data.answer },
      { userId: actor.userId ?? null, req, startRun: () => Promise.reject(new HttpError(400, 'Not a retry.')) },
    );
    res.json({ success: true, item: await dbEnrichmentRepository.getQuestion(id) });
  }, 'Failed to answer DB enrichment question.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return true;
      }
      return false;
    },
  }));

  router.post('/questions/:id([^/]+)/dismiss', asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      throw new HttpError(400, 'Invalid question id.');
    }
    await dbEnrichmentRepository.dismissQuestion(id);
    res.json({ success: true });
  }, 'Failed to dismiss DB enrichment question.'));

  app.use('/api/db-enrichment', routeGuard, router);
};
