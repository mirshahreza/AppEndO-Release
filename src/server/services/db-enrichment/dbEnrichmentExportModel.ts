import type {
  DbEnrichmentDocumentation,
  DbEnrichmentDocumentationObject,
  DbEnrichmentObjectType,
  DbEnrichmentQuestion,
} from '../../../shared/api/contracts/db-enrichment';
import type { ExportLabels } from './dbEnrichmentExportLabels';
import { objectKey } from './dbEnrichmentDomains';

/**
 * #112 Phase 4 — what every export (Word, Markdown, HTML) shows, in one place: the groups of
 * objects (business domains, or object types before domains exist), the summary, the routine
 * catalog, the glossary and the open questions. The renderers only lay it out.
 */

export const OBJECT_TYPE_ORDER: DbEnrichmentObjectType[] = ['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER'];

export const OBJECT_TYPE_KEY: Record<DbEnrichmentObjectType, string> = {
  TABLE: 'dbEnrichment.objectType.table',
  VIEW: 'dbEnrichment.objectType.view',
  PROCEDURE: 'dbEnrichment.objectType.procedure',
  FUNCTION: 'dbEnrichment.objectType.function',
  TRIGGER: 'dbEnrichment.objectType.trigger',
};

const OBJECT_TYPE_GROUP_KEY: Record<DbEnrichmentObjectType, string> = {
  TABLE: 'dbEnrichment.export.tables',
  VIEW: 'dbEnrichment.export.views',
  PROCEDURE: 'dbEnrichment.export.procedures',
  FUNCTION: 'dbEnrichment.export.functions',
  TRIGGER: 'dbEnrichment.export.triggers',
};

export type ExportGroup = {
  /** Stable key for file names and anchors. */
  key: string;
  title: string;
  description: string;
  cohesion: number | null;
  objects: DbEnrichmentDocumentationObject[];
};

export const percent = (value: number | null | undefined): string => (
  value === null || value === undefined ? '—' : `${Math.round(value * 100)}%`
);

export const formatDate = (iso: string, locale: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(date);
  } catch {
    return date.toISOString();
  }
};

/** File-name-safe base of the export files. */
export const exportFileBase = (documentation: DbEnrichmentDocumentation): string => {
  const base = documentation.dataSourceName.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'database';
  return `${base}-documentation-${documentation.language}`;
};

/** File-name-safe key: letters, digits, dash and underscore. */
export const safeKey = (value: string): string => value.toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'group';

/**
 * The object groups: the business domains in their order (each object once), then any object no
 * domain has; before domains exist, one group per object type.
 */
export const buildExportGroups = (documentation: DbEnrichmentDocumentation, labels: ExportLabels): ExportGroup[] => {
  const byKey = new Map(documentation.objects.map((object) => [objectKey(object.objectType, object.objectName), object]));
  const placed = new Set<string>();
  const groups: ExportGroup[] = [];
  for (const domain of documentation.domains) {
    const objects: DbEnrichmentDocumentationObject[] = [];
    for (const member of domain.members) {
      const key = objectKey(member.objectType, member.objectName);
      const object = byKey.get(key);
      if (!object || placed.has(key)) continue;
      placed.add(key);
      objects.push(object);
    }
    if (objects.length > 0) {
      groups.push({ key: safeKey(domain.key), title: domain.name, description: domain.description, cohesion: domain.cohesion, objects });
    }
  }
  const rest = documentation.objects.filter((object) => !placed.has(objectKey(object.objectType, object.objectName)));
  if (groups.length === 0) {
    for (const type of OBJECT_TYPE_ORDER) {
      const objects = rest.filter((object) => object.objectType === type);
      if (objects.length > 0) {
        groups.push({ key: safeKey(type), title: labels.t(OBJECT_TYPE_GROUP_KEY[type]), description: '', cohesion: null, objects });
      }
    }
  } else if (rest.length > 0) {
    groups.push({ key: 'not-grouped', title: labels.t('dbEnrichment.export.notGrouped'), description: labels.t('dbEnrichment.export.notGroupedDescription'), cohesion: null, objects: rest });
  }
  return groups;
};

export type SummaryRow = { label: string; value: string };

export const buildSummaryRows = (documentation: DbEnrichmentDocumentation, labels: ExportLabels): SummaryRow[] => {
  const { metrics } = documentation;
  const rows: SummaryRow[] = [
    { label: labels.t('dbEnrichment.export.dataSource'), value: `${documentation.dataSourceName} (${documentation.dataSourceType})` },
    { label: labels.t('dbEnrichment.export.readiness'), value: labels.t(`dbEnrichment.readiness.${metrics.readiness}`) },
    {
      label: labels.t('dbEnrichment.export.coverage'),
      value: `${percent(metrics.coverage)} (${labels.t('dbEnrichment.export.countOfTotal', { count: metrics.itemsDescribed, total: metrics.itemsTotal })})`,
    },
    { label: labels.t('dbEnrichment.export.confidence'), value: percent(metrics.confidence) },
    { label: labels.t('dbEnrichment.export.verified'), value: `${percent(metrics.verified)} (${metrics.itemsVerified})` },
    { label: labels.t('dbEnrichment.export.statOpenQuestions'), value: String(metrics.openQuestionCount) },
  ];
  for (const counts of metrics.byObjectType) {
    if (counts.total > 0) {
      rows.push({
        label: labels.t(OBJECT_TYPE_GROUP_KEY[counts.objectType]),
        value: labels.t('dbEnrichment.export.countOfTotal', { count: counts.described, total: counts.total }),
      });
    }
  }
  if (documentation.domains.length > 0) {
    rows.push({ label: labels.t('dbEnrichment.export.domainsTitle'), value: String(documentation.domains.length) });
  }
  if (documentation.glossary.length > 0) {
    rows.push({ label: labels.t('dbEnrichment.export.glossaryTitle'), value: String(documentation.glossary.length) });
  }
  return rows;
};

/** Stored procedures and functions, for the catalog: what each does and how to call it. */
export const buildRoutineCatalog = (documentation: DbEnrichmentDocumentation): DbEnrichmentDocumentationObject[] => (
  documentation.objects.filter((object) => object.objectType === 'PROCEDURE' || object.objectType === 'FUNCTION')
);

export const openQuestions = (documentation: DbEnrichmentDocumentation): DbEnrichmentQuestion[] => (
  documentation.questions.filter((question) => question.status === 'open')
);

export const questionTarget = (question: DbEnrichmentQuestion): string => (
  question.columnName ? `${question.objectName}.${question.columnName}` : question.objectName
);

/** Domain names by key, for the glossary's domain column. */
export const domainNames = (documentation: DbEnrichmentDocumentation): Map<string, string> => (
  new Map(documentation.domains.map((domain) => [domain.key, domain.name]))
);

const mermaidName = (name: string): string => {
  const cleaned = name.replace(/[^A-Za-z0-9_]/g, '_');
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `t_${cleaned}`;
};

const mermaidType = (dataType: string): string => (dataType.replace(/[^A-Za-z0-9_]/g, '') || 'value');

/**
 * A Mermaid `erDiagram` of a group's tables and views (the most important first, up to `maxTables`)
 * with the relations between them; null when the group has none.
 */
export const buildMermaidErDiagram = (objects: DbEnrichmentDocumentationObject[], maxTables: number): string | null => {
  const tables = objects
    .filter((object) => object.objectType === 'TABLE' || object.objectType === 'VIEW')
    .slice()
    .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0))
    .slice(0, maxTables);
  if (tables.length === 0) return null;
  const names = new Set(tables.map((table) => table.objectName.toLowerCase()));
  const lines = ['erDiagram'];
  for (const table of tables) {
    const keyColumns = table.columns.filter((column) => column.isPrimaryKey || table.relations.some((relation) => relation.fromColumn === column.name));
    const shown = (keyColumns.length > 0 ? keyColumns : table.columns.slice(0, 3)).slice(0, 12);
    if (shown.length === 0) {
      lines.push(`  ${mermaidName(table.objectName)} {`, '    value placeholder', '  }');
      continue;
    }
    lines.push(`  ${mermaidName(table.objectName)} {`);
    for (const column of shown) {
      const marks = [column.isPrimaryKey ? 'PK' : '', table.relations.some((relation) => relation.fromColumn === column.name) ? 'FK' : '']
        .filter(Boolean).join(',');
      lines.push(`    ${mermaidType(column.dataType)} ${mermaidName(column.name)}${marks ? ` ${marks}` : ''}`);
    }
    lines.push('  }');
  }
  const seen = new Set<string>();
  for (const table of tables) {
    for (const relation of table.relations) {
      if (!names.has(relation.toTable.toLowerCase())) continue;
      const target = tables.find((candidate) => candidate.objectName.toLowerCase() === relation.toTable.toLowerCase());
      if (!target) continue;
      const edge = `${table.objectName}|${relation.fromColumn}|${target.objectName}`;
      if (seen.has(edge)) continue;
      seen.add(edge);
      const line = relation.source === 'inferred' ? '..' : '--';
      lines.push(`  ${mermaidName(target.objectName)} ||${line}o{ ${mermaidName(table.objectName)} : "${relation.fromColumn.replace(/"/g, "'")}"`);
    }
  }
  return lines.join('\n');
};
