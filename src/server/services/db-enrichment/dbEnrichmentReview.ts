import type {
  DbEnrichmentAnswerType,
  DbEnrichmentKnowledge,
  DbEnrichmentObjectType,
  DbEnrichmentQuestion,
  DbEnrichmentReviewGroup,
  DbEnrichmentReviewMember,
  DbEnrichmentReviewQueue,
  DbEnrichmentReviewResult,
  DbEnrichmentReviewSkipReason,
  DbEnrichmentSettings,
  ReviewDbEnrichmentQuestionsInput,
} from '../../../shared/api/contracts/db-enrichment';
import { reviewDbEnrichmentQuestionsInputSchema } from '../../../shared/api/contracts/db-enrichment';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import type { DbEnrichmentItem } from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import {
  emitKnowledgeDescribed,
  emitKnowledgeStatusChanged,
  type DbEnrichmentAuditRequest,
} from '../../domain/db-enrichment/dbEnrichmentRecordEvents';

/**
 * #112 Phase 3 — the human review loop: the queue of open questions (most worth a person's time
 * first, similar ones grouped) and what a person does with them.
 */

const objectKey = (objectType: string, objectName: string): string => `${objectType}:${objectName}`;
const columnKey = (objectType: string, objectName: string, columnName: string): string => (
  `${objectType}:${objectName}:${columnName.toLowerCase()}`
);

/** A name as an object list writes it, without schema or brackets, lower-cased: dbo.[orders] → orders. */
export const bareObjectName = (name: string): string => {
  const last = name.split('.').pop() ?? name;
  return last.replace(/[[\]"`]/g, '').trim().toLowerCase();
};

const answerTypeOf = (candidates: string[], draft: string | null): DbEnrichmentAnswerType => {
  if (candidates.length >= 2) return 'choice';
  return draft ? 'confirm' : 'text';
};

const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** Importance × uncertainty, both 0–1. An object whose importance is not known yet counts as 0. */
export const reviewPriority = (importance: number | null, confidence: number | null): number => (
  Number(((importance ?? 0) * (1 - (confidence ?? 0))).toFixed(4))
);

/** The open questions of a data source as review groups, the most worth answering first. */
export const buildReviewQueue = async (dataSourceId: string): Promise<DbEnrichmentReviewQueue> => {
  const [questions, items] = await Promise.all([
    dbEnrichmentRepository.listQuestions(dataSourceId, 'open'),
    itemRepository.listItemsForDataSource(dataSourceId, { kinds: ['OBJECT', 'COLUMN'] }),
  ]);
  const objects = new Map<string, DbEnrichmentItem>();
  const columns = new Map<string, DbEnrichmentItem>();
  for (const item of items) {
    if (item.itemKind === 'OBJECT') objects.set(objectKey(item.objectType, item.objectName), item);
    else columns.set(columnKey(item.objectType, item.objectName, item.itemName), item);
  }

  const groups = new Map<string, DbEnrichmentReviewGroup>();
  // The same question asked again (older runs) is shown once; settling it closes the others too.
  const seen = new Set<string>();
  for (const question of questions) {
    const identity = `${objectKey(question.objectType, question.objectName)}:${question.columnName?.toLowerCase() ?? ''}:${question.kind}`;
    if (seen.has(identity)) continue;
    seen.add(identity);
    const object = objects.get(objectKey(question.objectType, question.objectName));
    const target = question.columnName
      ? columns.get(columnKey(question.objectType, question.objectName, question.columnName))
      : object;
    const draft = textOrNull(target?.description);
    const importance = object?.importance ?? null;
    const confidence = target?.confidence ?? null;
    const member: DbEnrichmentReviewMember = {
      questionId: question.id,
      objectType: question.objectType,
      objectName: question.objectName,
      columnName: question.columnName,
      kind: question.kind,
      question: question.question,
      reason: question.reason,
      candidates: question.candidates,
      draft,
      hint: textOrNull(target?.details.reviewHint),
      importance,
      confidence,
      priority: reviewPriority(importance, confidence),
      answerType: answerTypeOf(question.candidates, draft),
    };
    // The same column name and kind across objects is one group; a question about an object stands alone.
    const key = question.columnName ? `${question.kind}:${question.columnName.toLowerCase()}` : `question:${question.id}`;
    const group = groups.get(key);
    if (group) {
      group.members.push(member);
      group.priority = Number((group.priority + member.priority).toFixed(4));
    } else {
      groups.set(key, { key, kind: question.kind, columnName: question.columnName, priority: member.priority, members: [member] });
    }
  }

  const ordered = [...groups.values()].map((group) => ({
    ...group,
    members: [...group.members].sort((a, b) => b.priority - a.priority || a.objectName.localeCompare(b.objectName)),
  }));
  ordered.sort((a, b) => b.priority - a.priority || b.members.length - a.members.length || a.key.localeCompare(b.key));
  return { dataSourceId, openQuestions: questions.length, groups: ordered };
};

type ReviewDeps = {
  userId: number | null;
  req?: DbEnrichmentAuditRequest;
  /** Starts a full run scoped to these objects (the route's own run starter). */
  startRun: (input: { dataSourceId: string; tables: string[]; modelId?: string }) => Promise<{ runId: number }>;
};

/** Loads each object's rows once per action. */
const createItemCache = (dataSourceId: string) => {
  const cache = new Map<string, Promise<DbEnrichmentItem[]>>();
  return (objectType: DbEnrichmentObjectType, objectName: string): Promise<DbEnrichmentItem[]> => {
    const key = objectKey(objectType, objectName);
    let rows = cache.get(key);
    if (!rows) {
      rows = itemRepository.listItemsForObject(dataSourceId, objectType, objectName);
      cache.set(key, rows);
    }
    return rows;
  };
};

const findTarget = (rows: DbEnrichmentItem[], question: DbEnrichmentQuestion): DbEnrichmentItem | undefined => (
  question.columnName
    ? rows.find((row) => row.itemKind === 'COLUMN' && row.itemName.toLowerCase() === question.columnName!.toLowerCase())
    : rows.find((row) => row.itemKind === 'OBJECT')
);

const PROPAGATE_TO = new Set(['pending', 'needs-review', 'inferred']);
const PROPAGATE_OVER = new Set(['human_authored', 'human_answered', 'existing_comment']);

/**
 * Carries a person's answer about a column to the same-named column of the views and routines built
 * on its object (and on those, up to the depth in the settings). A column a person wrote, confirmed
 * or answered is never overwritten; its open questions are closed.
 */
export const propagateAnswer = async (input: {
  dataSourceId: string;
  objectName: string;
  columnName: string;
  answer: string;
  settings: DbEnrichmentSettings;
  knowledge: DbEnrichmentKnowledge[];
  req?: DbEnrichmentAuditRequest;
  userId: number | null;
  /** Rows already written by an earlier answer of the same action: not written twice. */
  written?: Set<number>;
}): Promise<number> => {
  const { settings } = input;
  if (!settings.review.propagateAnswers) return 0;
  const column = input.columnName.toLowerCase();
  const source = `${input.objectName}.${input.columnName}`;
  const readsFrom = (object: DbEnrichmentKnowledge): Set<string> => new Set([
    ...object.dependsOn.map((ref) => bareObjectName(ref.objectName)),
    ...(object.definitionInsight?.reads ?? []).map(bareObjectName),
  ]);

  let frontier = new Set([bareObjectName(input.objectName)]);
  const visited = new Set(frontier);
  let written = 0;
  for (let depth = 0; depth < settings.review.propagationDepth && frontier.size > 0; depth += 1) {
    const next = new Set<string>();
    for (const object of input.knowledge) {
      const name = bareObjectName(object.objectName);
      if (visited.has(name) || object.status === 'out-of-scope') continue;
      if (![...readsFrom(object)].some((read) => frontier.has(read))) continue;
      const target = object.columns.find((entry) => entry.columnName.toLowerCase() === column);
      if (!target) continue;
      next.add(name);
      visited.add(name);
      if (!PROPAGATE_TO.has(target.status ?? 'pending') || (target.confidenceBasis && PROPAGATE_OVER.has(target.confidenceBasis))) continue;
      const rows = await itemRepository.listItemsForObject(input.dataSourceId, object.objectType, object.objectName);
      const item = rows.find((row) => row.itemKind === 'COLUMN' && row.itemName === target.columnName);
      if (!item || input.written?.has(item.id)) continue;
      input.written?.add(item.id);
      await itemRepository.updateItemMeaning({
        dataSourceId: input.dataSourceId,
        itemKind: 'COLUMN',
        objectType: object.objectType,
        objectName: object.objectName,
        itemName: target.columnName,
        description: input.answer,
        confidence: settings.confidenceByBasis.answer_propagated,
        confidenceBasis: 'answer_propagated',
        status: 'inferred',
        evidence: [{ basis: 'answer_propagated', note: `From the answer about ${source}` }],
        updatedBy: input.userId,
      });
      await dbEnrichmentRepository.dismissOpenQuestionsFor({
        dataSourceId: input.dataSourceId,
        objectType: object.objectType,
        objectName: object.objectName,
        columnName: target.columnName,
      });
      emitKnowledgeDescribed({ item, description: input.answer, action: 'propagate', from: source, req: input.req });
      written += 1;
    }
    frontier = next;
  }
  return written;
};

/** Escapes a name into an exact, case-insensitive out-of-scope pattern. */
export const exactNamePattern = (name: string): string => `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;

/**
 * What a person does with one or more review questions (see `dbEnrichmentReviewActionSchema`).
 * Questions that are unknown, already closed, of another data source, or (confirm) without a draft
 * are skipped and listed with the reason; the others are done.
 */
export const reviewQuestions = async (
  raw: ReviewDbEnrichmentQuestionsInput,
  deps: ReviewDeps,
): Promise<DbEnrichmentReviewResult> => {
  const input = reviewDbEnrichmentQuestionsInputSchema.parse(raw);
  const ids = [...new Set(input.questionIds)];
  const found = new Map((await dbEnrichmentRepository.getQuestions(ids)).map((question) => [question.id, question]));
  const skipped: DbEnrichmentReviewResult['skipped'] = [];
  const skip = (questionId: number, reason: DbEnrichmentReviewSkipReason) => skipped.push({ questionId, reason });
  const open: DbEnrichmentQuestion[] = [];
  for (const id of ids) {
    const question = found.get(id);
    if (!question) skip(id, 'not-found');
    else if (question.dataSourceId !== input.dataSourceId) skip(id, 'other-data-source');
    else if (question.status !== 'open') skip(id, 'not-open');
    else open.push(question);
  }

  const rowsOf = createItemCache(input.dataSourceId);
  let done = 0;
  let propagated = 0;
  let runId: number | null = null;

  /** Closes the other open questions about the same object or column (asked again by older runs). */
  const closeRepeats = (question: DbEnrichmentQuestion) => dbEnrichmentRepository.dismissOpenQuestionsFor({
    dataSourceId: question.dataSourceId,
    objectType: question.objectType,
    objectName: question.objectName,
    columnName: question.columnName,
  });

  if (input.action === 'dismiss') {
    for (const question of open) {
      await dbEnrichmentRepository.dismissQuestion(question.id);
      await closeRepeats(question);
      done += 1;
    }
    return { done, skipped, propagated, runId };
  }

  if (input.action === 'out-of-scope') {
    const settings = await dbEnrichmentRepository.getSettings(input.dataSourceId);
    const objects = new Map(open.map((question) => [objectKey(question.objectType, question.objectName), question]));
    const patterns = [...settings.harvest.outOfScopePatterns];
    for (const question of objects.values()) {
      const pattern = exactNamePattern(question.objectName);
      if (!patterns.includes(pattern)) patterns.push(pattern);
      const changed = await itemRepository.markObjectOutOfScope(input.dataSourceId, question.objectType, question.objectName);
      for (const item of changed) {
        emitKnowledgeStatusChanged({ item, status: 'out-of-scope', action: 'out-of-scope', questionId: question.id, req: deps.req });
      }
      await dbEnrichmentRepository.dismissOpenQuestionsForObject({
        dataSourceId: input.dataSourceId,
        objectType: question.objectType,
        objectName: question.objectName,
      });
    }
    if (patterns.length !== settings.harvest.outOfScopePatterns.length) {
      await dbEnrichmentRepository.saveSettings(
        input.dataSourceId,
        { ...settings, harvest: { ...settings.harvest, outOfScopePatterns: patterns.slice(0, 100) } },
        deps.userId,
      );
    }
    return { done: open.length, skipped, propagated, runId };
  }

  if (input.action === 'retry') {
    const objects = new Map<string, { objectType: DbEnrichmentObjectType; objectName: string }>();
    for (const question of open) {
      const target = findTarget(await rowsOf(question.objectType, question.objectName), question);
      await itemRepository.patchItemDetails(input.dataSourceId, question.objectType, question.objectName, [{
        itemKind: question.columnName ? 'COLUMN' : 'OBJECT',
        itemName: question.columnName ? (target?.itemName ?? question.columnName) : '',
        patch: { reviewHint: input.hint },
      }]);
      objects.set(objectKey(question.objectType, question.objectName), question);
      done += 1;
    }
    if (objects.size > 0) {
      ({ runId } = await deps.startRun({
        dataSourceId: input.dataSourceId,
        tables: [...new Set([...objects.values()].map((object) => object.objectName))],
        ...(input.modelId ? { modelId: input.modelId } : {}),
      }));
    }
    return { done, skipped, propagated, runId };
  }

  // answer / confirm
  const settings = await dbEnrichmentRepository.getSettings(input.dataSourceId);
  let knowledge: DbEnrichmentKnowledge[] | null = null;
  const written = new Set<number>();
  for (const question of open) {
    const target = findTarget(await rowsOf(question.objectType, question.objectName), question);
    const text = input.action === 'answer' ? input.answer! : textOrNull(target?.description);
    if (!text) {
      skip(question.id, 'no-draft');
      continue;
    }
    await dbEnrichmentRepository.answerQuestion(question.id, { answer: text, answeredBy: deps.userId });
    await closeRepeats(question);
    if (target) {
      emitKnowledgeDescribed({ item: target, description: text, action: input.action, questionId: question.id, req: deps.req });
    }
    done += 1;
    if (question.columnName && settings.review.propagateAnswers) {
      knowledge ??= await itemRepository.listKnowledgeForDataSource(input.dataSourceId);
      propagated += await propagateAnswer({
        dataSourceId: input.dataSourceId,
        objectName: question.objectName,
        columnName: question.columnName,
        answer: text,
        settings,
        knowledge,
        req: deps.req,
        userId: deps.userId,
        written,
      });
    }
  }
  return { done, skipped, propagated, runId };
};
