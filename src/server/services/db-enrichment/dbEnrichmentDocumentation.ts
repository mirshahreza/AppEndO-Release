import { HttpError } from '../../errors/HttpError';
import type {
  DbEnrichmentDocumentation,
  DbEnrichmentDocumentationObject,
  DbEnrichmentKnowledge,
  DbEnrichmentObjectType,
} from '../../../shared/api/contracts/db-enrichment';
import type { DataSourcesService } from '../data-sources.service';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import * as domainRepository from '../../domain/db-enrichment/dbEnrichmentDomainRepository';
import { objectKey, OTHER_DOMAIN_KEY } from './dbEnrichmentDomains';
import { computeDbEnrichmentMetrics } from './dbEnrichmentMetrics';

/**
 * #112 — the documentation model of a data source, built only from what the runs stored in the
 * platform database: no live introspection, so it is fast for thousands of objects and never
 * touches the customer database. Every export renders this one structure.
 */

const TYPE_ORDER: Record<DbEnrichmentObjectType, number> = { TABLE: 0, VIEW: 1, PROCEDURE: 2, FUNCTION: 3, TRIGGER: 4 };

const toDocumentationObject = (knowledge: DbEnrichmentKnowledge): DbEnrichmentDocumentationObject => ({
  objectType: knowledge.objectType,
  objectName: knowledge.objectName,
  purpose: knowledge.tablePurpose ?? null,
  confidence: knowledge.tableConfidence ?? null,
  status: knowledge.status,
  importance: knowledge.importance,
  rowCount: knowledge.rowCount,
  parentObject: knowledge.parentObject,
  definition: knowledge.definition,
  dependsOn: knowledge.dependsOn,
  usedBy: knowledge.usedBy,
  columns: knowledge.columns.map((column) => ({
    name: column.columnName,
    dataType: column.dataType ?? '',
    isPrimaryKey: column.isPrimaryKey ?? false,
    nullable: column.nullable ?? true,
    meaning: column.meaning || null,
    confidence: column.meaning ? column.confidence : null,
    confidenceBasis: column.meaning ? column.confidenceBasis : null,
    status: column.status ?? 'pending',
    ...(column.valueGlossary ? { valueGlossary: column.valueGlossary } : {}),
    ...(column.profile ? { profile: column.profile } : {}),
  })),
  parameters: knowledge.parameters,
  relations: knowledge.relations.map((relation) => ({
    fromColumn: relation.fromColumn,
    toTable: relation.toTable,
    toColumn: relation.toColumn,
    intent: relation.intent,
    confidence: relation.confidence,
    source: relation.source ?? 'declared',
    ...(relation.methods ? { methods: relation.methods } : {}),
    ...(relation.inclusionRatio !== undefined ? { inclusionRatio: relation.inclusionRatio } : {}),
  })),
  definitionInsight: knowledge.definitionInsight ?? null,
});

export const buildDbEnrichmentDocumentation = async (
  dataSourcesService: DataSourcesService,
  dataSourceId: string,
): Promise<DbEnrichmentDocumentation> => {
  const source = dataSourcesService.list({}).body.items.find((item) => item.id === dataSourceId);
  if (!source) {
    throw new HttpError(404, 'Data source not found.');
  }
  const [knowledge, questions, metrics, settings, storedDomains, terms] = await Promise.all([
    dbEnrichmentRepository.listKnowledgeForDataSource(dataSourceId),
    dbEnrichmentRepository.listQuestions(dataSourceId),
    computeDbEnrichmentMetrics(dataSourceId),
    dbEnrichmentRepository.getSettings(dataSourceId),
    domainRepository.listDomains(dataSourceId),
    domainRepository.listTerms(dataSourceId),
  ]);
  const objects = knowledge
    .filter((entry) => entry.status !== 'out-of-scope')
    .map(toDocumentationObject)
    .sort((a, b) => TYPE_ORDER[a.objectType] - TYPE_ORDER[b.objectType] || a.objectName.localeCompare(b.objectName));

  // Domains show only documented objects, each in one domain; a domain left empty is dropped.
  const documented = new Set(objects.map((object) => objectKey(object.objectType, object.objectName)));
  const placed = new Set<string>();
  const domains = storedDomains
    .filter((domain) => domain.status !== 'dismissed')
    .map((domain) => ({
      key: domain.key,
      name: domain.name,
      description: domain.description ?? '',
      cohesion: domain.cohesion,
      members: domain.members
        .filter((member) => {
          const key = objectKey(member.objectType, member.objectName);
          if (!documented.has(key) || placed.has(key)) return false;
          placed.add(key);
          return true;
        })
        .map((member) => ({ objectType: member.objectType, objectName: member.objectName })),
    }))
    .filter((domain) => domain.members.length > 0)
    .sort((a, b) => Number(a.key === OTHER_DOMAIN_KEY) - Number(b.key === OTHER_DOMAIN_KEY));

  const glossary = terms
    .filter((term) => term.status !== 'dismissed')
    .map((term) => ({ term: term.term, definition: term.definition, synonyms: term.synonyms, domainKeys: term.domainKeys }))
    .sort((a, b) => a.term.localeCompare(b.term));

  return {
    dataSourceId,
    dataSourceName: source.name,
    dataSourceType: source.type,
    generatedAt: new Date().toISOString(),
    language: settings.knowledgeLanguage,
    metrics,
    objects,
    questions,
    domains,
    glossary,
  };
};
