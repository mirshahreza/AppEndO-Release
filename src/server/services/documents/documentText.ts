import { inflateRawSync } from 'node:zlib';
import AdmZip from 'adm-zip';
import ExcelJS from 'exceljs';
import { DOCUMENT_MAX_TEXT_CHARS, EXCEL_MIME_TYPE, PDF_MIME_TYPE, WORD_MIME_TYPE } from '../../../shared/api/contracts/documents/types';
import { PdfReadError, readPdfText, type PdfFailure } from './pdfText';

/**
 * #203 — what a file says, as text: Word, Excel and PDF files, and plain text. Headings and tables stay
 * recognizable (Markdown). The file comes from outside, so its unpacked size is limited while it is
 * unpacked, whatever the file claims.
 */

export class DocumentUnreadableError extends Error {}

const MAX_UNPACKED_BYTES = 30 * 1024 * 1024;

export type DocumentText = { text: string; isCut: boolean };

const cut = (text: string): DocumentText => {
  const clean = text.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return clean.length > DOCUMENT_MAX_TEXT_CHARS ? { text: clean.slice(0, DOCUMENT_MAX_TEXT_CHARS), isCut: true } : { text: clean, isCut: false };
};

/** Unpacks one entry, never past `limit` bytes. */
const unpack = (entry: AdmZip.IZipEntry, limit: number): Buffer => {
  const packed = entry.getCompressedData();
  if (entry.header.method === 0) return packed;
  if (entry.header.method !== 8) throw new DocumentUnreadableError('The file is packed in an unknown way.');
  return inflateRawSync(packed, { maxOutputLength: Math.max(1, limit) });
};

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (value: string): string => value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
  if (name[0] !== '#') return ENTITIES[name] ?? whole;
  const code = name[1]?.toLowerCase() === 'x' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

/** Reads `word/document.xml` in one pass. Deleted text of tracked changes is `w:delText`, so it is left out. */
const wordText = (xml: string): string => {
  const out: string[] = [];
  let line = '';
  let heading = '';
  const cells: string[][] = [];
  for (const [token, style, text] of xml.matchAll(/<w:pStyle w:val="([^"]*)"[^>]*>|<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br(?: [^>]*)?\/>|<\/w:p>|<w:tr[ >]|<\/w:tc>|<\/w:tr>/g)) {
    if (style !== undefined) {
      const level = /^(?:heading|title)\s*([1-6])?$/i.exec(style);
      heading = level ? `${'#'.repeat(Number(level[1] ?? 1))} ` : '';
    } else if (text !== undefined) line += decodeXml(text);
    else if (token === '<w:tab/>') line += '\t';
    else if (token.startsWith('<w:br')) line += cells.length > 0 ? ' ' : '\n';
    else if (token.startsWith('<w:tr')) cells.push([]);
    else if (token === '</w:p>') {
      // Inside a table a paragraph is a part of its cell.
      if (cells.length > 0) line += ' ';
      else {
        out.push(line.trim() ? `${heading}${line.trimEnd()}` : '');
        line = '';
      }
      heading = '';
    } else if (token === '</w:tc>') {
      cells.at(-1)?.push(line.trim());
      line = '';
    } else {
      const row = cells.pop() ?? [];
      // A table inside a cell becomes a part of that cell.
      if (cells.length > 0) line += `${row.join(' | ')} `;
      else out.push(rowText(row));
    }
  }
  if (line.trim()) out.push(line);
  return out.join('\n');
};

/** A `|` inside a cell is written as in Markdown, so the columns stay apart. */
const rowText = (cells: string[]): string => `| ${cells.map((cell) => cell.replace(/\|/g, '\\|')).join(' | ')} |`;

const cellText = (cell: ExcelJS.Cell): string => {
  if (cell.isMerged && cell.master !== cell) return '';
  const raw = cell.value;
  const value = raw && typeof raw === 'object' && 'result' in raw ? raw.result : raw;
  if (value instanceof Date) return value.toISOString().replace('T00:00:00.000Z', '').replace(/\.\d+Z$/, 'Z');
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? cell.text : String(value);
};

const excelText = async (bytes: Buffer): Promise<string> => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  const out: string[] = [];
  let length = 0;
  for (const sheet of workbook.worksheets) {
    if (sheet.state !== 'visible') continue;
    out.push(`## ${sheet.name}`);
    sheet.eachRow((row) => {
      if (length > DOCUMENT_MAX_TEXT_CHARS) return;
      const values: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell) => { values.push(cellText(cell).replace(/\s+/g, ' ').trim()); });
      if (!values.some(Boolean)) return;
      const line = rowText(values);
      length += line.length;
      out.push(line);
    });
    out.push('');
  }
  return out.join('\n');
};

const PDF_FAILURES: Readonly<Record<PdfFailure, string>> = {
  password: 'The file is protected by a password.',
  damaged: 'The file could not be read: it is damaged or not a PDF file.',
  tooHeavy: 'The file could not be read: it takes too much time or memory.',
};

const pdfFileText = async (bytes: Buffer): Promise<DocumentText> => {
  const text = await readPdfText(bytes).catch((error: unknown) => {
    throw error instanceof PdfReadError ? new DocumentUnreadableError(PDF_FAILURES[error.reason]) : error;
  });
  if (!text) throw new DocumentUnreadableError('This PDF has no text, only pictures: it is probably scanned.');
  // A font that does not say which letters it draws gives signs without a meaning.
  const unknown = text.match(/[\ufffd\ue000-\uf8ff\u0001-\u0008\u000e-\u001f]/g)?.length ?? 0;
  if (unknown > text.length * 0.2) throw new DocumentUnreadableError('The letters of this PDF cannot be read: its fonts do not name them.');
  return cut(text);
};

/** Throws `DocumentUnreadableError` for a broken file or one that is too large once unpacked. */
export const readDocumentText = async (bytes: Buffer, mimeType: string): Promise<DocumentText> => {
  if (mimeType === PDF_MIME_TYPE) return pdfFileText(bytes);
  if (mimeType !== WORD_MIME_TYPE && mimeType !== EXCEL_MIME_TYPE) return cut(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  try {
    const entries = new AdmZip(bytes).getEntries();
    if (mimeType === WORD_MIME_TYPE) {
      const main = entries.find((entry) => entry.entryName === 'word/document.xml');
      if (!main) throw new DocumentUnreadableError('This is not a Word file.');
      return cut(wordText(unpack(main, MAX_UNPACKED_BYTES).toString('utf8')));
    }
    if (!entries.some((entry) => entry.entryName === 'xl/workbook.xml')) throw new DocumentUnreadableError('This is not an Excel file.');
    // The reader below unpacks everything by itself, so the real size is measured first.
    let left = MAX_UNPACKED_BYTES;
    for (const entry of entries) left -= unpack(entry, left).byteLength;
    return cut(await excelText(bytes));
  } catch (error) {
    if (error instanceof DocumentUnreadableError) throw error;
    throw new DocumentUnreadableError('The file could not be read: it is damaged, protected by a password, or too large.');
  }
};
