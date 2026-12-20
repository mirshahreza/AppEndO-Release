import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type {
  DbEnrichmentDocumentation,
  DbEnrichmentDocumentationObject,
  DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import type { ExportLabels } from './dbEnrichmentExportLabels';
import {
  buildExportGroups,
  buildRoutineCatalog,
  buildSummaryRows,
  domainNames,
  formatDate,
  OBJECT_TYPE_KEY,
  openQuestions,
  percent,
  questionTarget,
} from './dbEnrichmentExportModel';

/**
 * #112 Phase 4 — the Word export: a cover, a table of contents (Word fills it on open), the
 * summary, one chapter per business domain with each object's columns or parameters, the catalog
 * of stored procedures and functions, the glossary and, as an appendix, the open questions.
 * Persian and Arabic exports are right to left; names of objects and code stay left to right.
 */

const CODE_FONT = 'Consolas';
const HEADER_FILL = 'E2E8F0';

type Writer = {
  rtl: boolean;
  /** A paragraph of plain text (or runs) in the document's direction. */
  paragraph: (content: string | TextRun[], options?: { heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel]; italics?: boolean; bold?: boolean; size?: number; alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]; pageBreakBefore?: boolean }) => Paragraph;
  text: (value: string, options?: { bold?: boolean; italics?: boolean; size?: number; color?: string }) => TextRun;
  /** A name or code: left to right in a monospace font. */
  code: (value: string) => TextRun;
  table: (headers: string[], rows: (string | TextRun[])[][]) => Table;
};

const createWriter = (rtl: boolean): Writer => {
  const text: Writer['text'] = (value, options = {}) => new TextRun({
    text: value,
    ...(options.bold ? { bold: true } : {}),
    ...(options.italics ? { italics: true } : {}),
    ...(options.size ? { size: options.size, sizeComplexScript: options.size } : {}),
    ...(options.color ? { color: options.color } : {}),
    ...(rtl ? { rightToLeft: true } : {}),
  });
  const code: Writer['code'] = (value) => new TextRun({ text: value, font: CODE_FONT, size: 18 });
  const paragraph: Writer['paragraph'] = (content, options = {}) => new Paragraph({
    children: typeof content === 'string'
      ? [text(content, { bold: options.bold, italics: options.italics, size: options.size })]
      : content,
    ...(options.heading ? { heading: options.heading } : {}),
    ...(options.alignment ? { alignment: options.alignment } : {}),
    ...(options.pageBreakBefore ? { pageBreakBefore: true } : {}),
    ...(rtl ? { bidirectional: true } : {}),
    spacing: { after: 120 },
  });
  const cellOf = (content: string | TextRun[], header: boolean): TableCell => new TableCell({
    children: [new Paragraph({
      children: typeof content === 'string' ? [text(content, { bold: header, size: 18 })] : content,
      ...(rtl ? { bidirectional: true } : {}),
    })],
    ...(header ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: HEADER_FILL } } : {}),
  });
  const table: Writer['table'] = (headers, rows) => new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    ...(rtl ? { visuallyRightToLeft: true } : {}),
    rows: [
      new TableRow({ tableHeader: true, children: headers.map((header) => cellOf(header, true)) }),
      ...rows.map((row) => new TableRow({ children: row.map((value) => cellOf(value, false)) })),
    ],
  });
  return { rtl, text, code, paragraph, table };
};

type Block = Paragraph | Table | TableOfContents;

const objectBlocks = (
  object: DbEnrichmentDocumentationObject,
  labels: ExportLabels,
  settings: DbEnrichmentSettings,
  w: Writer,
): Block[] => {
  const { t } = labels;
  const blocks: Block[] = [
    w.paragraph([w.code(object.objectName), w.text(`  (${t(OBJECT_TYPE_KEY[object.objectType])})`)], { heading: HeadingLevel.HEADING_3 }),
    w.paragraph(object.purpose ?? t('dbEnrichment.export.noPurpose'), { italics: !object.purpose }),
  ];
  const facts: string[] = [];
  if (object.confidence !== null) facts.push(`${t('dbEnrichment.export.confidence')}: ${percent(object.confidence)}`);
  if (object.rowCount !== null) facts.push(`${t('dbEnrichment.export.rows')}: ${object.rowCount.toLocaleString(labels.locale)}`);
  if (object.importance !== null) facts.push(`${t('dbEnrichment.export.importance')}: ${percent(object.importance)}`);
  if (object.parentObject) facts.push(`${t('dbEnrichment.export.firesOn')}: ${object.parentObject}`);
  if (facts.length > 0) blocks.push(w.paragraph(facts.join(' · '), { size: 18 }));

  if (object.columns.length > 0) {
    blocks.push(w.table(
      [t('dbEnrichment.export.columnHeader'), t('dbEnrichment.export.typeHeader'), t('dbEnrichment.export.keyHeader'), t('dbEnrichment.export.meaningHeader'), t('dbEnrichment.export.confidence')],
      object.columns.map((column) => {
        const glossary = column.valueGlossary && column.valueGlossary.length > 0
          ? ` (${column.valueGlossary.map((entry) => `${entry.value} = ${entry.meaning}`).join('; ')})`
          : '';
        return [
          [w.code(column.name)],
          [w.code(column.dataType)],
          column.isPrimaryKey ? 'PK' : '',
          `${column.meaning ?? '—'}${glossary}`,
          percent(column.confidence),
        ];
      }),
    ));
  }
  if (object.parameters.length > 0) {
    blocks.push(w.table(
      [t('dbEnrichment.export.parameterHeader'), t('dbEnrichment.export.typeHeader'), t('dbEnrichment.export.meaningHeader')],
      object.parameters.map((parameter) => [[w.code(parameter.name)], [w.code(parameter.dataType)], parameter.meaning || '—']),
    ));
  }
  if (object.relations.length > 0) {
    blocks.push(w.paragraph(t('dbEnrichment.export.relationships'), { bold: true }));
    for (const relation of object.relations) {
      const runs = [w.code(`${relation.fromColumn} → ${relation.toTable}.${relation.toColumn}`)];
      if (relation.intent) runs.push(w.text(` — ${relation.intent}`));
      if (relation.source === 'inferred') runs.push(w.text(` (${t('dbEnrichment.export.inferred')})`, { italics: true }));
      blocks.push(w.paragraph(runs));
    }
  }
  const insight = object.definitionInsight;
  if (insight) {
    if (insight.output) blocks.push(w.paragraph([w.text(`${t('dbEnrichment.export.output')}: `, { bold: true }), w.text(insight.output)]));
    if (insight.reads.length > 0) blocks.push(w.paragraph([w.text(`${t('dbEnrichment.export.reads')}: `, { bold: true }), w.code(insight.reads.join(', '))]));
    if (insight.writes.length > 0) blocks.push(w.paragraph([w.text(`${t('dbEnrichment.export.writes')}: `, { bold: true }), w.code(insight.writes.join(', '))]));
    for (const [labelKey, list] of [['dbEnrichment.export.filters', insight.filters], ['dbEnrichment.export.rules', insight.rules]] as const) {
      if (list.length === 0) continue;
      blocks.push(w.paragraph(t(labelKey), { bold: true }));
      for (const entry of list) blocks.push(w.paragraph(`• ${entry}`));
    }
    if (insight.whenToUse) blocks.push(w.paragraph([w.text(`${t('dbEnrichment.export.whenToUse')}: `, { bold: true }), w.text(insight.whenToUse)]));
    if (insight.exampleCall) blocks.push(new Paragraph({ children: [w.code(insight.exampleCall.trim())] }));
    if (!insight.grounded) blocks.push(w.paragraph(t('dbEnrichment.export.needsReview', { names: insight.ungroundedNames.join(', ') }), { italics: true }));
  }
  if (object.dependsOn.length > 0) {
    blocks.push(w.paragraph([w.text(`${t('dbEnrichment.export.uses')}: `, { bold: true }), w.code(object.dependsOn.map((ref) => ref.objectName).join(', '))]));
  }
  if (object.usedBy.length > 0) {
    blocks.push(w.paragraph([w.text(`${t('dbEnrichment.export.usedBy')}: `, { bold: true }), w.code(object.usedBy.map((ref) => ref.objectName).join(', '))]));
  }
  if (object.definition && settings.export.includeDefinitions) {
    blocks.push(w.paragraph(t('dbEnrichment.export.definition'), { bold: true }));
    for (const line of object.definition.trim().split(/\r?\n/)) {
      blocks.push(new Paragraph({ children: [new TextRun({ text: line || ' ', font: CODE_FONT, size: 16 })], spacing: { after: 0 } }));
    }
  }
  return blocks;
};

/** The Word export as a .docx file. */
export const renderDbEnrichmentWord = async (
  documentation: DbEnrichmentDocumentation,
  labels: ExportLabels,
  settings: DbEnrichmentSettings,
): Promise<Buffer> => {
  const { t } = labels;
  const w = createWriter(labels.direction === 'rtl');
  const groups = buildExportGroups(documentation, labels);
  const routines = buildRoutineCatalog(documentation);
  const questions = openQuestions(documentation);
  const title = t('dbEnrichment.export.documentTitle', { name: documentation.dataSourceName });

  const blocks: Block[] = [
    // Cover
    w.paragraph(t('dbEnrichment.export.eyebrow'), { alignment: AlignmentType.CENTER, size: 22 }),
    w.paragraph(title, { heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER }),
    w.paragraph(`${documentation.dataSourceName} · ${documentation.dataSourceType}`, { alignment: AlignmentType.CENTER }),
    w.paragraph(t('dbEnrichment.export.introGenerated', { date: formatDate(documentation.generatedAt, labels.locale) }), { alignment: AlignmentType.CENTER, size: 20 }),
    new Paragraph({ children: [new PageBreak()] }),
    // Contents
    w.paragraph(t('dbEnrichment.export.contents'), { heading: HeadingLevel.HEADING_1 }),
    new TableOfContents(t('dbEnrichment.export.contents'), { hyperlink: true, headingStyleRange: '1-2' }),
    w.paragraph(t('dbEnrichment.export.tocHint'), { italics: true, size: 18 }),
    // Summary
    w.paragraph(t('dbEnrichment.export.summary'), { heading: HeadingLevel.HEADING_1, pageBreakBefore: true }),
    w.table([t('dbEnrichment.export.measure'), t('dbEnrichment.export.value')], buildSummaryRows(documentation, labels).map((row) => [row.label, row.value])),
  ];

  // Domains
  if (groups.length > 0) {
    blocks.push(w.paragraph(documentation.domains.length > 0 ? t('dbEnrichment.export.domainsTitle') : t('dbEnrichment.export.objects'), { heading: HeadingLevel.HEADING_1, pageBreakBefore: true }));
    if (documentation.domains.length > 0) blocks.push(w.paragraph(t('dbEnrichment.export.domainsDescription')));
    for (const group of groups) {
      blocks.push(w.paragraph(group.title, { heading: HeadingLevel.HEADING_2 }));
      if (group.description) blocks.push(w.paragraph(group.description));
      const facts = [t('dbEnrichment.export.objectCount', { count: group.objects.length })];
      if (group.cohesion !== null) facts.push(`${t('dbEnrichment.export.cohesion')}: ${percent(group.cohesion)}`);
      blocks.push(w.paragraph(facts.join(' · '), { size: 18 }));
      for (const object of group.objects) blocks.push(...objectBlocks(object, labels, settings, w));
    }
  }

  // Procedure and function catalog
  if (routines.length > 0) {
    blocks.push(w.paragraph(t('dbEnrichment.export.routinesTitle'), { heading: HeadingLevel.HEADING_1, pageBreakBefore: true }));
    blocks.push(w.paragraph(t('dbEnrichment.export.routinesDescription')));
    blocks.push(w.table(
      [t('dbEnrichment.export.nameHeader'), t('dbEnrichment.export.typeHeader'), t('dbEnrichment.export.meaningHeader'), t('dbEnrichment.export.whenToUse')],
      routines.map((routine) => [
        [w.code(routine.objectName)],
        t(OBJECT_TYPE_KEY[routine.objectType]),
        routine.purpose ?? '—',
        routine.definitionInsight?.whenToUse ?? '—',
      ]),
    ));
  }

  // Glossary
  if (documentation.glossary.length > 0) {
    const names = domainNames(documentation);
    blocks.push(w.paragraph(t('dbEnrichment.export.glossaryTitle'), { heading: HeadingLevel.HEADING_1, pageBreakBefore: true }));
    blocks.push(w.table(
      [t('dbEnrichment.export.termHeader'), t('dbEnrichment.export.meaningHeader'), t('dbEnrichment.export.synonymsHeader'), t('dbEnrichment.export.domainsHeader')],
      documentation.glossary.map((term) => [
        [w.text(term.term, { bold: true, size: 18 })],
        term.definition,
        term.synonyms.join(', '),
        term.domainKeys.map((key) => names.get(key) ?? key).join(', '),
      ]),
    ));
  }

  // Appendix: open questions
  if (questions.length > 0) {
    blocks.push(w.paragraph(t('dbEnrichment.export.appendixQuestions'), { heading: HeadingLevel.HEADING_1, pageBreakBefore: true }));
    blocks.push(w.paragraph(t('dbEnrichment.export.questionsDescription')));
    for (const question of questions) {
      blocks.push(w.paragraph([w.code(questionTarget(question)), w.text(` — ${question.question}`)]));
    }
  }

  const document = new Document({
    title,
    creator: 'AppEndO',
    features: { updateFields: true },
    styles: {
      default: {
        document: { run: { font: { ascii: 'Calibri', hAnsi: 'Calibri', cs: 'Tahoma' }, size: 21 } },
      },
    },
    sections: [{ children: blocks }],
  });
  return Packer.toBuffer(document);
};
