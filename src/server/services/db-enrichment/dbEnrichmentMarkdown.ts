import JSZip from 'jszip';
import type {
  DbEnrichmentDocumentation,
  DbEnrichmentDocumentationObject,
  DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import type { ExportLabels } from './dbEnrichmentExportLabels';
import {
  buildExportGroups,
  buildMermaidErDiagram,
  buildRoutineCatalog,
  buildSummaryRows,
  domainNames,
  formatDate,
  OBJECT_TYPE_KEY,
  openQuestions,
  percent,
  questionTarget,
  type ExportGroup,
} from './dbEnrichmentExportModel';

/**
 * #112 Phase 4 — the Markdown export: a zip with README.md (summary and contents), one file per
 * business domain (with a Mermaid `erDiagram` of its tables), the procedure and function catalog,
 * the glossary and the open questions. Fixed words come from the culture bundle of the export's
 * language; the texts are already translated when the export is in another language.
 */

/** Escapes text for a Markdown table cell: pipes, and line breaks become spaces. */
const cell = (value: string | null | undefined): string => (
  (value ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim()
);

/** GitHub-style heading anchor, so links inside a file work in common renderers. */
const anchor = (text: string): string => text
  .toLowerCase()
  .trim()
  .replace(/[^\p{L}\p{N}\s_-]/gu, '')
  .replace(/\s+/g, '-');

const objectHeading = (object: DbEnrichmentDocumentationObject, labels: ExportLabels): string => (
  `${object.objectName} (${labels.t(OBJECT_TYPE_KEY[object.objectType])})`
);

const renderObject = (
  object: DbEnrichmentDocumentationObject,
  labels: ExportLabels,
  settings: DbEnrichmentSettings,
  lines: string[],
): void => {
  const { t } = labels;
  lines.push(`### ${objectHeading(object, labels)}`, '');
  lines.push(object.purpose ? object.purpose : `_${t('dbEnrichment.export.noPurpose')}_`, '');
  const facts: string[] = [];
  if (object.confidence !== null) facts.push(`${t('dbEnrichment.export.confidence')}: ${percent(object.confidence)}`);
  if (object.rowCount !== null) facts.push(`${t('dbEnrichment.export.rows')}: ${object.rowCount.toLocaleString(labels.locale)}`);
  if (object.parentObject) facts.push(`${t('dbEnrichment.export.firesOn')}: \`${object.parentObject}\``);
  if (object.importance !== null) facts.push(`${t('dbEnrichment.export.importance')}: ${percent(object.importance)}`);
  if (facts.length > 0) lines.push(facts.join(' · '), '');

  if (object.columns.length > 0) {
    lines.push(
      `| ${t('dbEnrichment.export.columnHeader')} | ${t('dbEnrichment.export.typeHeader')} | ${t('dbEnrichment.export.keyHeader')} | ${t('dbEnrichment.export.nullHeader')} | ${t('dbEnrichment.export.meaningHeader')} | ${t('dbEnrichment.export.confidence')} |`,
      '|---|---|---|---|---|---|',
    );
    for (const column of object.columns) {
      const glossary = column.valueGlossary && column.valueGlossary.length > 0
        ? ` (${column.valueGlossary.map((entry) => `${entry.value} = ${entry.meaning}`).join('; ')})`
        : '';
      lines.push(`| \`${cell(column.name)}\` | ${cell(column.dataType)} | ${column.isPrimaryKey ? 'PK' : ''} | ${column.nullable ? t('dbEnrichment.export.yes') : t('dbEnrichment.export.no')} | ${cell((column.meaning ?? '') + glossary) || '—'} | ${percent(column.confidence)} |`);
    }
    lines.push('');
  }

  if (object.parameters.length > 0) {
    lines.push(`| ${t('dbEnrichment.export.parameterHeader')} | ${t('dbEnrichment.export.typeHeader')} | ${t('dbEnrichment.export.meaningHeader')} |`, '|---|---|---|');
    for (const parameter of object.parameters) {
      lines.push(`| \`${cell(parameter.name)}\` | ${cell(parameter.dataType)} | ${cell(parameter.meaning) || '—'} |`);
    }
    lines.push('');
  }

  if (object.relations.length > 0) {
    lines.push(`**${t('dbEnrichment.export.relationships')}**`, '');
    for (const relation of object.relations) {
      const inferred = relation.source === 'inferred'
        ? ` _(${t('dbEnrichment.export.inferred')}${relation.inclusionRatio !== null && relation.inclusionRatio !== undefined ? `, ${t('dbEnrichment.export.sampledMatch', { value: percent(relation.inclusionRatio) })}` : ''})_`
        : '';
      lines.push(`- \`${relation.fromColumn}\` → \`${relation.toTable}.${relation.toColumn}\`${relation.intent ? ` — ${relation.intent}` : ''}${inferred}`);
    }
    lines.push('');
  }

  const insight = object.definitionInsight;
  if (insight) {
    if (insight.output) lines.push(`**${t('dbEnrichment.export.output')}:** ${insight.output}`, '');
    if (insight.reads.length > 0) lines.push(`**${t('dbEnrichment.export.reads')}:** ${insight.reads.map((name) => `\`${name}\``).join(', ')}`, '');
    if (insight.writes.length > 0) lines.push(`**${t('dbEnrichment.export.writes')}:** ${insight.writes.map((name) => `\`${name}\``).join(', ')}`, '');
    if (insight.filters.length > 0) lines.push(`**${t('dbEnrichment.export.filters')}**`, '', ...insight.filters.map((filter) => `- ${filter}`), '');
    if (insight.rules.length > 0) lines.push(`**${t('dbEnrichment.export.rules')}**`, '', ...insight.rules.map((rule) => `- ${rule}`), '');
    if (insight.whenToUse) lines.push(`**${t('dbEnrichment.export.whenToUse')}:** ${insight.whenToUse}`, '');
    if (insight.exampleCall) lines.push(`**${t('dbEnrichment.export.example')}**`, '', '```sql', insight.exampleCall.trim(), '```', '');
    if (!insight.grounded) lines.push(`> ${t('dbEnrichment.export.needsReview', { names: insight.ungroundedNames.join(', ') })}`, '');
  }

  if (object.dependsOn.length > 0) {
    lines.push(`**${t('dbEnrichment.export.uses')}:** ${object.dependsOn.map((ref) => `\`${ref.objectName}\``).join(', ')}`, '');
  }
  if (object.usedBy.length > 0) {
    lines.push(`**${t('dbEnrichment.export.usedBy')}:** ${object.usedBy.map((ref) => `\`${ref.objectName}\``).join(', ')}`, '');
  }

  if (object.definition && settings.export.includeDefinitions) {
    lines.push(`<details><summary>${t('dbEnrichment.export.definition')}</summary>`, '', '```sql', object.definition.trim(), '```', '', '</details>', '');
  }
};

const finish = (lines: string[]): string => `${lines.join('\n').trimEnd()}\n`;

const groupFileName = (group: ExportGroup, index: number): string => `domains/${String(index + 1).padStart(2, '0')}-${group.key}.md`;

/** One domain's file: what it is about, its diagram, its objects. */
export const renderGroupMarkdown = (
  group: ExportGroup,
  labels: ExportLabels,
  settings: DbEnrichmentSettings,
): string => {
  const { t } = labels;
  const lines: string[] = [`# ${group.title}`, ''];
  if (group.description) lines.push(group.description, '');
  const facts = [t('dbEnrichment.export.objectCount', { count: group.objects.length })];
  if (group.cohesion !== null) facts.push(`${t('dbEnrichment.export.cohesion')}: ${percent(group.cohesion)}`);
  lines.push(facts.join(' · '), '', `[← ${t('dbEnrichment.export.contents')}](../README.md)`, '');
  const diagram = buildMermaidErDiagram(group.objects, settings.export.diagramMaxTables);
  if (diagram) lines.push(`## ${t('dbEnrichment.export.diagram')}`, '', '```mermaid', diagram, '```', '');
  lines.push(`## ${t('dbEnrichment.export.objects')}`, '');
  for (const object of group.objects) lines.push(`- [${object.objectName}](#${anchor(objectHeading(object, labels))})`);
  lines.push('');
  for (const object of group.objects) renderObject(object, labels, settings, lines);
  return finish(lines);
};

export type MarkdownFile = { path: string; content: string };

/** Every file of the Markdown export, README first. */
export const renderDbEnrichmentMarkdownFiles = (
  documentation: DbEnrichmentDocumentation,
  labels: ExportLabels,
  settings: DbEnrichmentSettings,
): MarkdownFile[] => {
  const { t } = labels;
  const groups = buildExportGroups(documentation, labels);
  const routines = buildRoutineCatalog(documentation);
  const questions = openQuestions(documentation);
  const files: MarkdownFile[] = [];

  const readme: string[] = [
    `# ${t('dbEnrichment.export.documentTitle', { name: documentation.dataSourceName })}`,
    '',
    t('dbEnrichment.export.introGenerated', { date: formatDate(documentation.generatedAt, labels.locale) }),
    '',
    `## ${t('dbEnrichment.export.summary')}`,
    '',
    `| ${t('dbEnrichment.export.measure')} | ${t('dbEnrichment.export.value')} |`,
    '|---|---|',
    ...buildSummaryRows(documentation, labels).map((row) => `| ${cell(row.label)} | ${cell(row.value)} |`),
    '',
    `## ${t('dbEnrichment.export.contents')}`,
    '',
  ];
  groups.forEach((group, index) => {
    readme.push(`- [${group.title}](${groupFileName(group, index)}) — ${t('dbEnrichment.export.objectCount', { count: group.objects.length })}`);
  });
  if (routines.length > 0) readme.push(`- [${t('dbEnrichment.export.routinesTitle')}](routines.md)`);
  if (documentation.glossary.length > 0) readme.push(`- [${t('dbEnrichment.export.glossaryTitle')}](glossary.md)`);
  if (questions.length > 0) readme.push(`- [${t('dbEnrichment.export.questionsTitle')}](questions.md)`);
  files.push({ path: 'README.md', content: finish(readme) });

  groups.forEach((group, index) => {
    files.push({ path: groupFileName(group, index), content: renderGroupMarkdown(group, labels, settings) });
  });

  if (routines.length > 0) {
    const lines = [`# ${t('dbEnrichment.export.routinesTitle')}`, '', t('dbEnrichment.export.routinesDescription'), '', `[← ${t('dbEnrichment.export.contents')}](README.md)`, ''];
    for (const routine of routines) {
      lines.push(`## ${objectHeading(routine, labels)}`, '', routine.purpose ?? `_${t('dbEnrichment.export.noPurpose')}_`, '');
      if (routine.parameters.length > 0) {
        lines.push(`| ${t('dbEnrichment.export.parameterHeader')} | ${t('dbEnrichment.export.typeHeader')} | ${t('dbEnrichment.export.meaningHeader')} |`, '|---|---|---|');
        for (const parameter of routine.parameters) lines.push(`| \`${cell(parameter.name)}\` | ${cell(parameter.dataType)} | ${cell(parameter.meaning) || '—'} |`);
        lines.push('');
      }
      const insight = routine.definitionInsight;
      if (insight?.output) lines.push(`**${t('dbEnrichment.export.output')}:** ${insight.output}`, '');
      if (insight?.whenToUse) lines.push(`**${t('dbEnrichment.export.whenToUse')}:** ${insight.whenToUse}`, '');
      if (insight?.exampleCall) lines.push('```sql', insight.exampleCall.trim(), '```', '');
    }
    files.push({ path: 'routines.md', content: finish(lines) });
  }

  if (documentation.glossary.length > 0) {
    const names = domainNames(documentation);
    const lines = [
      `# ${t('dbEnrichment.export.glossaryTitle')}`, '', `[← ${t('dbEnrichment.export.contents')}](README.md)`, '',
      `| ${t('dbEnrichment.export.termHeader')} | ${t('dbEnrichment.export.meaningHeader')} | ${t('dbEnrichment.export.synonymsHeader')} | ${t('dbEnrichment.export.domainsHeader')} |`,
      '|---|---|---|---|',
    ];
    for (const term of documentation.glossary) {
      lines.push(`| **${cell(term.term)}** | ${cell(term.definition)} | ${cell(term.synonyms.join(', '))} | ${cell(term.domainKeys.map((key) => names.get(key) ?? key).join(', '))} |`);
    }
    files.push({ path: 'glossary.md', content: finish(lines) });
  }

  if (questions.length > 0) {
    const lines = [`# ${t('dbEnrichment.export.questionsTitle')}`, '', t('dbEnrichment.export.questionsDescription'), '', `[← ${t('dbEnrichment.export.contents')}](README.md)`, ''];
    for (const question of questions) lines.push(`- **${questionTarget(question)}** — ${question.question}`);
    files.push({ path: 'questions.md', content: finish(lines) });
  }
  return files;
};

/** The Markdown export as one zip file. */
export const renderDbEnrichmentMarkdownZip = async (
  documentation: DbEnrichmentDocumentation,
  labels: ExportLabels,
  settings: DbEnrichmentSettings,
): Promise<Buffer> => {
  const zip = new JSZip();
  for (const file of renderDbEnrichmentMarkdownFiles(documentation, labels, settings)) zip.file(file.path, file.content);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};
