import type {
  DbEnrichmentExportQuery,
  DbEnrichmentKnowledgeLanguage,
  DbEnrichmentTranslationStatus,
} from '../../../shared/api/contracts/db-enrichment';
import type { DataSourcesService } from '../data-sources.service';
import * as dbEnrichmentRepository from '../../domain/db-enrichment/dbEnrichmentRepository';
import { buildDbEnrichmentDocumentation } from './dbEnrichmentDocumentation';
import { loadExportLabels } from './dbEnrichmentExportLabels';
import { exportFileBase } from './dbEnrichmentExportModel';
import { renderDbEnrichmentHtml } from './dbEnrichmentHtml';
import { renderDbEnrichmentMarkdownZip } from './dbEnrichmentMarkdown';
import { localizeDocumentation, translationStatus } from './dbEnrichmentTranslation';
import { renderDbEnrichmentWord } from './dbEnrichmentWord';

/**
 * #112 Phase 4 — one export file: the documentation model, in the asked language from the stored
 * translations (a text not translated yet stays in the knowledge language and is counted), laid
 * out as Word, a Markdown zip or one HTML page.
 */

export type DbEnrichmentExportFile = {
  fileName: string;
  contentType: string;
  body: Buffer;
  language: DbEnrichmentKnowledgeLanguage;
  /** Texts not translated yet: they appear in the knowledge language. */
  untranslated: number;
};

export const buildDbEnrichmentExport = async (
  dataSourcesService: DataSourcesService,
  query: DbEnrichmentExportQuery,
): Promise<DbEnrichmentExportFile> => {
  const [documentation, settings] = await Promise.all([
    buildDbEnrichmentDocumentation(dataSourcesService, query.dataSourceId),
    dbEnrichmentRepository.getSettings(query.dataSourceId),
  ]);
  const language = query.language ?? documentation.language;
  const { documentation: localized, untranslated } = await localizeDocumentation(documentation, language);
  const labels = loadExportLabels(language);
  const base = exportFileBase(localized);
  if (query.format === 'word') {
    return {
      fileName: `${base}.docx`,
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      body: await renderDbEnrichmentWord(localized, labels, settings),
      language,
      untranslated,
    };
  }
  if (query.format === 'markdown') {
    return {
      fileName: `${base}-markdown.zip`,
      contentType: 'application/zip',
      body: await renderDbEnrichmentMarkdownZip(localized, labels, settings),
      language,
      untranslated,
    };
  }
  return {
    fileName: `${base}.html`,
    contentType: 'text/html; charset=utf-8',
    body: Buffer.from(renderDbEnrichmentHtml(localized, labels), 'utf8'),
    language,
    untranslated,
  };
};

export const getDbEnrichmentTranslationStatus = async (
  dataSourcesService: DataSourcesService,
  dataSourceId: string,
  language: DbEnrichmentKnowledgeLanguage,
): Promise<DbEnrichmentTranslationStatus> => (
  translationStatus(await buildDbEnrichmentDocumentation(dataSourcesService, dataSourceId), language)
);
