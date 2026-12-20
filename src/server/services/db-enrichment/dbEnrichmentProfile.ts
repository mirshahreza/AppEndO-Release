import type {
  DbEnrichmentColumnCategory,
  DbEnrichmentColumnProfile,
  DbEnrichmentSettings,
  DbEnrichmentValuePattern,
} from '../../../shared/api/contracts/db-enrichment';
import { SENSITIVE_COLUMN_PATTERN, mapWithConcurrency } from '../../utils/sqlSchemaSemantics';
import type { EdgeDbQueryFn } from '../server-function.service';
import * as itemRepository from '../../domain/db-enrichment/dbEnrichmentItemRepository';
import {
  buildProfileStatsSql,
  buildSampleRowsSql,
  buildTopValuesSql,
  isStringType,
  toHarvestDialect,
  type HarvestDialect,
} from './dbEnrichmentHarvestSql';
import type { HarvestedObject } from './dbEnrichmentHarvest';
import type { DbEnrichmentResourceTracker } from './dbEnrichmentResources';

/**
 * #112 Phase 1 — Profile: statistics of each column from a bounded sample of its table (null
 * share, distinct count, text length), value patterns (email, mobile, national id, Persian date,
 * JSON…), a category and a personal-data flag. Everything is computed here; no value goes to a
 * model at this stage. Frequent values are kept (in the platform database) only for non-personal
 * columns with few distinct values.
 */

const PATTERN_TESTS: Array<[DbEnrichmentValuePattern, (value: string) => boolean]> = [
  ['email', (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)],
  ['mobile', (value) => /^(\+98|0098|0)?9\d{9}$/.test(value.replace(/[\s-]/g, '')) || /^\+?[1-9]\d{9,14}$/.test(value.replace(/[\s-]/g, ''))],
  ['national_id', (value) => isIranianNationalId(value)],
  ['persian_date', (value) => /^1[34]\d{2}[/-](0?[1-9]|1[0-2])[/-](0?[1-9]|[12]\d|3[01])$/.test(value.trim())],
  ['iso_date', (value) => /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?/.test(value.trim())],
  ['url', (value) => /^https?:\/\/\S+$/i.test(value.trim())],
  ['guid', (value) => /^\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?$/i.test(value.trim())],
  ['json', (value) => {
    const trimmed = value.trim();
    if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) return false;
    try {
      JSON.parse(trimmed);
      return true;
    } catch {
      return false;
    }
  }],
  ['numeric_text', (value) => /^-?\d+(\.\d+)?$/.test(value.trim())],
];

function isIranianNationalId(value: string): boolean {
  const digits = value.trim();
  if (!/^\d{10}$/.test(digits) || /^(\d)\1{9}$/.test(digits)) return false;
  const check = Number(digits[9]);
  const sum = digits.slice(0, 9).split('').reduce((total, digit, index) => total + Number(digit) * (10 - index), 0) % 11;
  return sum < 2 ? check === sum : check === 11 - sum;
}

const PERSONAL_PATTERNS = new Set<DbEnrichmentValuePattern>(['email', 'mobile', 'national_id']);

const detectPatterns = (values: string[], ratio: number): DbEnrichmentValuePattern[] => {
  if (values.length === 0) return [];
  const found: DbEnrichmentValuePattern[] = [];
  for (const [pattern, test] of PATTERN_TESTS) {
    const matches = values.filter((value) => test(value)).length;
    if (matches / values.length >= ratio) found.push(pattern);
  }
  // A national id or mobile number is also numeric text; keep the more specific one only.
  return found.includes('numeric_text') && found.some((pattern) => pattern !== 'numeric_text')
    ? found.filter((pattern) => pattern !== 'numeric_text')
    : found;
};

const NUMERIC_TYPE = /int|decimal|numeric|float|real|double|money|number/i;
const MEASURE_TYPE = /decimal|numeric|float|real|double|money/i;
const FLAG_TYPE = /^(bit|bool|boolean)$/i;
const DATE_TYPE = /date|time/i;
const BINARY_TYPE = /binary|image|blob|bytea/i;
const JSON_TYPE = /json/i;

const categorize = (input: {
  dataType: string;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  distinctCount: number | null;
  nonNull: number;
  maxLength: number | null;
  patterns: DbEnrichmentValuePattern[];
  maxDistinctValues: number;
}): DbEnrichmentColumnCategory => {
  const { dataType, distinctCount, nonNull } = input;
  if (input.isPrimaryKey) return 'identifier';
  if (input.isForeignKey) return 'foreign_key';
  if (FLAG_TYPE.test(dataType)) return 'flag';
  if (BINARY_TYPE.test(dataType)) return 'binary';
  if (JSON_TYPE.test(dataType) || input.patterns.includes('json')) return 'json';
  if (DATE_TYPE.test(dataType)) return 'date';
  if (input.patterns.includes('persian_date') || input.patterns.includes('iso_date')) return 'date_text';
  if (input.patterns.includes('guid')) return 'identifier';
  const fewDistinct = distinctCount !== null && distinctCount > 0 && distinctCount <= input.maxDistinctValues;
  if (distinctCount === 2 && nonNull > 2) return 'flag';
  if (NUMERIC_TYPE.test(dataType)) {
    if (MEASURE_TYPE.test(dataType)) return 'measure';
    return fewDistinct ? 'code' : 'measure';
  }
  if (isStringType(dataType) || /char|text|string/i.test(dataType)) {
    if (fewDistinct) return (input.maxLength ?? 0) <= 12 ? 'code' : 'enum';
    return 'free_text';
  }
  return 'unknown';
};

type Row = Record<string, unknown>;

const num = (row: Row, key: string): number | null => {
  const value = row[key] ?? row[key.toUpperCase()];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
};

const toText = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }
  return String(value);
};

const SAMPLE_ROWS_FOR_PATTERNS = 50;

const profileTable = async (input: {
  edgeDbQuery: EdgeDbQueryFn;
  dialect: HarvestDialect;
  context: { dataSourceId: string; database?: string };
  object: HarvestedObject;
  settings: DbEnrichmentSettings;
  isPersonalName: (columnName: string) => boolean;
}): Promise<number> => {
  const { edgeDbQuery, dialect, context, object, settings } = input;
  const profiling = settings.profiling;
  const columns = object.columns.map((column) => ({ name: column.name, dataType: column.dataType }));
  const statsQuery = buildProfileStatsSql(dialect, object.objectName, columns, profiling.sampleRows);
  if (!statsQuery) return 0;
  const statsRows = (await edgeDbQuery(statsQuery.sql, [], context)).data as Row[];
  const stats = statsRows[0] ?? {};
  const rowsSampled = num(stats, 'rows_sampled') ?? 0;

  // A few rows of the text columns, for pattern detection (kept in memory only).
  const textColumns = statsQuery.columns.filter((column) => isStringType(column.dataType)).map((column) => column.name);
  const sampleByColumn = new Map<string, string[]>();
  if (textColumns.length > 0 && rowsSampled > 0) {
    const sampleSql = buildSampleRowsSql(dialect, object.objectName, textColumns, SAMPLE_ROWS_FOR_PATTERNS);
    if (sampleSql) {
      try {
        const rows = (await edgeDbQuery(sampleSql, [], context)).data as Row[];
        for (const name of textColumns) {
          sampleByColumn.set(name, rows.map((row) => toText(row[name])).filter((value): value is string => Boolean(value && value.trim())));
        }
      } catch {
        // patterns stay empty
      }
    }
  }

  const foreignKeyColumns = new Set(object.relations.map((edge) => edge.fromColumn));
  const patches: Array<{ itemKind: 'COLUMN'; itemName: string; patch: Record<string, unknown> }> = [];
  for (const planned of statsQuery.columns) {
    const field = object.columns.find((column) => column.name === planned.name);
    if (!field) continue;
    const nonNull = num(stats, `nn_${planned.index}`) ?? 0;
    const distinctCount = planned.distinct ? num(stats, `d_${planned.index}`) : null;
    const minLength = planned.length ? num(stats, `mn_${planned.index}`) : null;
    const maxLength = planned.length ? num(stats, `mx_${planned.index}`) : null;
    const patterns = detectPatterns(sampleByColumn.get(planned.name) ?? [], profiling.patternMatchRatio);
    const personal = SENSITIVE_COLUMN_PATTERN.test(planned.name)
      || input.isPersonalName(planned.name)
      || patterns.some((pattern) => PERSONAL_PATTERNS.has(pattern));
    const category = categorize({
      dataType: planned.dataType,
      isPrimaryKey: field.isPrimaryKey,
      isForeignKey: foreignKeyColumns.has(planned.name),
      distinctCount,
      nonNull,
      maxLength,
      patterns,
      maxDistinctValues: profiling.maxDistinctValues,
    });
    const profile: DbEnrichmentColumnProfile = {
      rowsSampled,
      nullRatio: rowsSampled > 0 ? Number(((rowsSampled - nonNull) / rowsSampled).toFixed(4)) : null,
      distinctCount,
      minLength,
      maxLength,
      category,
      patterns,
      personal,
    };

    const wantsTopValues = !personal
      && !field.isPrimaryKey
      && distinctCount !== null
      && distinctCount > 0
      && distinctCount <= profiling.maxDistinctValues
      && (category === 'code' || category === 'enum' || category === 'flag' || category === 'foreign_key');
    if (wantsTopValues) {
      const topSql = buildTopValuesSql(dialect, object.objectName, planned.name, profiling.sampleRows, profiling.maxDistinctValues);
      if (topSql) {
        try {
          const rows = (await edgeDbQuery(topSql, [], context)).data as Row[];
          profile.topValues = rows
            .map((row) => ({ value: toText(row.value ?? row.VALUE) ?? '', count: num(row, 'frequency') ?? 0 }))
            .filter((entry) => entry.value !== '');
          profile.topValuesComplete = distinctCount <= profiling.maxDistinctValues;
        } catch {
          // no frequent values
        }
      }
    }
    patches.push({ itemKind: 'COLUMN', itemName: planned.name, patch: { profile } });
  }
  await itemRepository.patchItemDetails(context.dataSourceId, object.objectType, object.objectName, patches);
  return patches.length;
};

export const profileDataSource = async (input: {
  edgeDbQuery: EdgeDbQueryFn;
  dataSourceId: string;
  sourceType: string;
  database?: string;
  objects: HarvestedObject[];
  /** `full` profiles every table again; `incremental` only new, changed or never-profiled ones. */
  mode: 'incremental' | 'full';
  settings: DbEnrichmentSettings;
  resources: DbEnrichmentResourceTracker;
  isPersonalName: (objectName: string, columnName: string) => boolean;
  emit: (message: string) => Promise<void>;
}): Promise<void> => {
  const { settings, resources } = input;
  if (!settings.profiling.enabled) {
    resources.skipped('profiling', 'disabled_in_settings');
    return;
  }
  const dialect = toHarvestDialect(input.sourceType);
  if (!dialect) {
    resources.skipped('profiling', 'not_supported_for_dialect');
    return;
  }
  const eligible = input.objects.filter((object) => (
    !object.outOfScope
    && object.columns.length > 0
    && (object.objectType === 'TABLE' || (settings.profiling.includeViews && object.objectType === 'VIEW'))
  ));
  if (eligible.length === 0) {
    resources.skipped('profiling', 'none_found');
    return;
  }
  const targets = input.mode === 'full'
    ? eligible
    : eligible.filter((object) => object.changed || object.missingProfile);
  if (targets.length === 0) {
    resources.used('profiling', 0);
    await input.emit('Profile: every table is already profiled and unchanged.');
    return;
  }
  const context = { dataSourceId: input.dataSourceId, database: input.database };
  let profiledColumns = 0;
  let failedTables = 0;
  let lastError: unknown = null;
  let done = 0;
  await mapWithConcurrency(targets, settings.harvest.concurrency, async (object) => {
    try {
      profiledColumns += await profileTable({
        edgeDbQuery: input.edgeDbQuery,
        dialect,
        context,
        object,
        settings,
        isPersonalName: (columnName) => input.isPersonalName(object.objectName, columnName),
      });
    } catch (error) {
      failedTables += 1;
      lastError = error;
    }
    done += 1;
    if (done % 50 === 0) await input.emit(`Profile: ${done}/${targets.length} table(s).`);
  });
  if (failedTables === targets.length) {
    resources.failed('profiling', lastError);
  } else if (failedTables > 0) {
    resources.set('profiling', 'partial', {
      reason: 'query_failed',
      detail: lastError instanceof Error ? lastError.message.slice(0, 500) : undefined,
      count: profiledColumns,
    });
  } else {
    resources.used('profiling', profiledColumns);
  }
  await input.emit(`Profile finished: ${profiledColumns} column(s) in ${targets.length - failedTables} table(s).`);
};
