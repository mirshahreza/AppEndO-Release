import {
  AlignmentType,
  Document,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import ExcelJS from 'exceljs';
import { EXCEL_MIME_TYPE, WORD_MIME_TYPE, type DocumentFormat } from '../../../shared/api/contracts/documents/types';
import { HttpError } from '../../errors/HttpError';
import { inlineRuns, isRightToLeft, parseDocumentBlocks, type DocumentBlock } from './documentBlocks';
import { htmlToPdf } from './htmlToPdf';

/** #203 — makes a Word, Excel or PDF file from the text the assistant wrote (`documentBlocks.ts`). */

const HEADINGS = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3 } as const;
const NUMBERING = 'numbers';

const toWord = async (title: string, blocks: DocumentBlock[], rtl: boolean): Promise<Buffer> => {
  const runs = (text: string, bold = false): TextRun[] => text.split('\n').flatMap((line, index) => (
    inlineRuns(line).map((run, at) => new TextRun({
      text: run.text, bold: bold || run.bold, rightToLeft: rtl, ...(index > 0 && at === 0 ? { break: 1 } : {}),
    }))
  ));
  const table = (rows: string[][]): Table => {
    const width = Math.max(...rows.map((row) => row.length));
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      visuallyRightToLeft: rtl,
      rows: rows.map((row, index) => new TableRow({
        tableHeader: index === 0,
        children: Array.from({ length: width }, (_, column) => new TableCell({
          children: [new Paragraph({ children: runs(row[column] ?? '', index === 0), bidirectional: rtl })],
        })),
      })),
    });
  };
  let lists = 0;
  const children = blocks.flatMap((block): Array<Paragraph | Table> => {
    if (block.kind === 'heading') return [new Paragraph({ children: runs(block.text), heading: HEADINGS[block.level], bidirectional: rtl })];
    if (block.kind === 'table') return [table(block.rows), new Paragraph({ children: [] })];
    if (block.kind === 'list') {
      lists += 1;
      return block.items.map((item) => new Paragraph({
        children: runs(item), bidirectional: rtl, ...(block.ordered ? { numbering: { reference: NUMBERING, level: 0, instance: lists } } : { bullet: { level: 0 } }),
      }));
    }
    return [new Paragraph({ children: runs(block.text), bidirectional: rtl, spacing: { after: 160 } })];
  });
  return Packer.toBuffer(new Document({
    title,
    numbering: { config: [{ reference: NUMBERING, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    sections: [{ children: [new Paragraph({ children: runs(title), heading: HeadingLevel.TITLE, bidirectional: rtl }), ...children] }],
  }));
};

/** Plain numbers become numbers; codes with a leading zero, phone numbers and dates stay text. */
const cellValue = (text: string): string | number => {
  const plain = text.replace(/\*\*/g, '');
  const digits = /^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(plain) ? plain.replace(/,/g, '') : plain;
  return /^-?(0|[1-9]\d{0,14})(\.\d{1,10})?$/.test(digits) ? Number(digits) : plain;
};

const toExcel = async (title: string, blocks: DocumentBlock[], rtl: boolean): Promise<Buffer> => {
  const workbook = new ExcelJS.Workbook();
  const names = new Set<string>();
  /** Excel's rules for a sheet name: 31 characters, none of these signs, and each once. */
  const sheetName = (wanted: string): string => {
    const base = wanted.replace(/[\\/?*[\]:]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 27) || 'Sheet';
    let name = base;
    for (let index = 2; names.has(name.toLowerCase()); index += 1) name = `${base} ${index}`;
    names.add(name.toLowerCase());
    return name;
  };
  let heading = title;
  for (const block of blocks) {
    if (block.kind === 'heading') heading = block.text;
    if (block.kind !== 'table') continue;
    const sheet = workbook.addWorksheet(sheetName(heading), { views: [{ state: 'frozen', ySplit: 1, rightToLeft: rtl }] });
    for (const row of block.rows) sheet.addRow(row.map(cellValue));
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((column, index) => {
      column.width = Math.min(50, 3 + Math.max(...block.rows.map((row) => (row[index] ?? '').length), 7));
    });
  }
  if (workbook.worksheets.length === 0) throw new HttpError(400, 'An Excel file needs at least one Markdown table in content; each table becomes a sheet.');
  return Buffer.from(await workbook.xlsx.writeBuffer());
};

const escapeHtml = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const toHtml = (title: string, blocks: DocumentBlock[], rtl: boolean): string => {
  const inline = (text: string): string => inlineRuns(text)
    .map((run) => (run.bold ? `<b>${escapeHtml(run.text)}</b>` : escapeHtml(run.text))).join('').replace(/\n/g, '<br>');
  const body = blocks.map((block) => {
    if (block.kind === 'heading') return `<h${block.level + 1}>${inline(block.text)}</h${block.level + 1}>`;
    if (block.kind === 'paragraph') return `<p>${inline(block.text)}</p>`;
    if (block.kind === 'list') {
      const tag = block.ordered ? 'ol' : 'ul';
      return `<${tag}>${block.items.map((item) => `<li>${inline(item)}</li>`).join('')}</${tag}>`;
    }
    const row = (cells: string[], tag: 'td' | 'th'): string => `<tr>${cells.map((cell) => `<${tag}>${inline(cell)}</${tag}>`).join('')}</tr>`;
    return `<table><thead>${row(block.rows[0]!, 'th')}</thead><tbody>${block.rows.slice(1).map((cells) => row(cells, 'td')).join('')}</tbody></table>`;
  }).join('\n');
  // The page loads nothing and runs nothing: it holds only the text above.
  return `<!DOCTYPE html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>@page{size:A4;margin:20mm}body{font:12pt/1.8 "Segoe UI",Tahoma,"Noto Sans Arabic","Noto Sans",sans-serif;color:#111}
h1{font-size:20pt}h2{font-size:16pt}h3{font-size:14pt}h4{font-size:12pt}h1,h2,h3,h4{break-after:avoid;line-height:1.4}
table{border-collapse:collapse;width:100%;margin:8pt 0}th,td{border:1px solid #999;padding:4pt 6pt;text-align:start;vertical-align:top}
th{background:#eee}tr{break-inside:avoid}</style></head><body><h1>${escapeHtml(title)}</h1>
${body}</body></html>`;
};

const MIME_TYPES: Record<DocumentFormat, string> = { docx: WORD_MIME_TYPE, xlsx: EXCEL_MIME_TYPE, pdf: 'application/pdf' };

export const writeDocument = async (format: DocumentFormat, title: string, content: string): Promise<{ bytes: Buffer; mimeType: string }> => {
  const rtl = isRightToLeft(`${title}\n${content}`);
  const parsed = parseDocumentBlocks(content);
  // The title is written once, also when the text starts with it.
  const blocks = parsed[0]?.kind === 'heading' && parsed[0].text === title ? parsed.slice(1) : parsed;
  const bytes = format === 'docx' ? await toWord(title, blocks, rtl)
    : format === 'xlsx' ? await toExcel(title, blocks, rtl)
      : await htmlToPdf(toHtml(title, blocks, rtl));
  return { bytes, mimeType: MIME_TYPES[format] };
};
