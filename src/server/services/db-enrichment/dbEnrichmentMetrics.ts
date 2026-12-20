import type {
  DbEnrichmentMetrics,
  DbEnrichmentObjectType,
  DbEnrichmentReadiness,
  DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';

/**
 * #112 — the three numbers of a data source's knowledge, instead of one misleading average:
 * - coverage: share of objects, columns and parameters that have a description at all;
 * - confidence: importance-weighted average confidence of the described ones;
 * - verified: share confirmed by a person (answered, written or verified).
 * Relations are left out: declared foreign keys are known by construction. Out-of-scope objects
 * (temp, backup, archive… by the settings' patterns) count for nothing.
 */

const OBJECT_TYPES: DbEnrichmentObjectType[] = ['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER'];

/** Every item weighs at least this much, so objects with no references still count. */
const BASE_WEIGHT = 0.1;

const round = (value: number): number => Number(value.toFixed(4));

export const computeDbEnrichmentMetrics = async (
  dataSourceId: string,
  settingsInput?: DbEnrichmentSettings,
): Promise<DbEnrichmentMetrics> => {
  const settings = settingsInput ?? await dbEnrichmentRepository.getSettings(dataSourceId);
  const [rows, questions, runs] = await Promise.all([
    itemRepository.listItemMetricRows(dataSourceId),
    dbEnrichmentRepository.listQuestions(dataSourceId, 'open'),
    dbEnrichmentRepository.listRunsForDataSource(dataSourceId, 20),
  ]);

  const objectStatus = new Map<string, { status: string; importance: number }>();
  for (const row of rows) {
    if (row.itemKind === 'OBJECT') {
      objectStatus.set(`${row.objectType}:${row.objectName}`, { status: row.status, importance: row.importance ?? 0 });
    }
  }
  const isOutOfScope = (objectType: string, objectName: string) => (
    objectStatus.get(`${objectType}:${objectName}`)?.status === 'out-of-scope'
  );

  let itemsTotal = 0;
  let itemsDescribed = 0;
  let itemsVerified = 0;
  let itemsOutOfScope = 0;
  let weightedConfidence = 0;
  let weightSum = 0;
  const byType = new Map<DbEnrichmentObjectType, { total: number; described: number; outOfScope: number }>(
    OBJECT_TYPES.map((type) => [type, { total: 0, described: 0, outOfScope: 0 }]),
  );

  for (const row of rows) {
    if (row.itemKind === 'RELATION') continue;
    if (row.itemKind === 'OBJECT') {
      const counts = byType.get(row.objectType);
      if (counts) {
        if (row.status === 'out-of-scope') counts.outOfScope += 1;
        else {
          counts.total += 1;
          if (itemRepository.isDescribedStatus(row.status)) counts.described += 1;
        }
      }
    }
    if (row.status === 'out-of-scope' || isOutOfScope(row.objectType, row.objectName)) {
      itemsOutOfScope += 1;
      continue;
    }
    itemsTotal += 1;
    if (row.status === 'verified' || row.status === 'human') itemsVerified += 1;
    if (itemRepository.isDescribedStatus(row.status)) {
      itemsDescribed += 1;
      if (row.confidence !== null) {
        const importance = objectStatus.get(`${row.objectType}:${row.objectName}`)?.importance ?? 0;
        const weight = BASE_WEIGHT + importance;
        weightedConfidence += row.confidence * weight;
        weightSum += weight;
      }
    }
  }

  const coverage = itemsTotal > 0 ? round(itemsDescribed / itemsTotal) : 0;
  const confidence = weightSum > 0 ? round(weightedConfidence / weightSum) : null;
  const verified = itemsTotal > 0 ? round(itemsVerified / itemsTotal) : 0;

  const blockingQuestionCount = questions.filter((question) => (
    (objectStatus.get(`${question.objectType}:${question.objectName}`)?.importance ?? 0) >= settings.readiness.criticalImportance
  )).length;

  const readinessRules = settings.readiness;
  let readiness: DbEnrichmentReadiness = 'draft';
  if (itemsTotal === 0) readiness = 'empty';
  else if (
    coverage >= readinessRules.completeCoverage
    && (confidence ?? 0) >= readinessRules.completeConfidence
    && blockingQuestionCount === 0
  ) readiness = 'complete';
  else if (coverage >= readinessRules.usableCoverage && (confidence ?? 0) >= readinessRules.usableConfidence) readiness = 'usable';

  const lastCompleted = runs.find((run) => run.status === 'completed');
  return {
    dataSourceId,
    readiness,
    coverage,
    confidence,
    verified,
    itemsTotal,
    itemsDescribed,
    itemsVerified,
    itemsOutOfScope,
    objectsTotal: [...byType.values()].reduce((sum, counts) => sum + counts.total, 0),
    byObjectType: OBJECT_TYPES.map((objectType) => ({ objectType, ...byType.get(objectType)! })),
    openQuestionCount: questions.length,
    blockingQuestionCount,
    enrichedAt: lastCompleted?.finishedAt ?? null,
    lastRun: runs[0] ?? null,
  };
};
