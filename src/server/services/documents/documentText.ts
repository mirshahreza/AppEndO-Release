import { setImmediate as nextTurn } from 'node:timers/promises';
import { FILE_MANAGER_ZIP_LIMITS, openZipWithinLimits } from '../../../core/archive/zipLimits';
import { DOCUMENT_MAX_TEXT_CHARS, EXCEL_MIME_TYPE, PDF_MIME_TYPE, WORD_MIME_TYPE } from '../../../shared/api/contracts/documents/types';
import { PdfReadError, readPdfText, type PdfFailure } from './pdfText';
import { readXlsx, XlsxReadError, type XlsxFailure } from './xlsxReader';

/**
 * #203 — what a file says, as text: Word, Excel and PDF files, and plain text. Headings and tables stay
 * recognizable (Markdown). The file comes from outside, so its unpacked size is limited while it is
 * unpacked, whatever the file claims.
 */

export class DocumentUnreadableError extends Error {}

const MAX_UNPACKED_BYTES = 30 * 1024 * 1024;
/** More than the text that is kept, because blank lines are taken out afterwards. */
const MAX_WORD_CHARS = DOCUMENT_MAX_TEXT_CHARS * 2;
/** After this many tags the other requests get a turn (#327): one file can hold millions. */
const WORD_TAGS_PER_TURN = 20_000;

export type DocumentText = { text: string; isCut: boolean };

const cut = (text: string): DocumentText => {
  const clean = text.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return clean.length > DOCUMENT_MAX_TEXT_CHARS ? { text: clean.slice(0, DOCUMENT_MAX_TEXT_CHARS), isCut: true } : { text: clean, isCut: false };
};

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (value: string): string => value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
  if (name[0] !== '#') return ENTITIES[name] ?? whole;
  const code = name[1]?.toLowerCase() === 'x' ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

/** Reads `word/document.xml` in one pass. Deleted text of tracked changes is `w:delText`, so it is left out. */
const wordText = async (xml: string): Promise<DocumentText> => {
  const out: string[] = [];
  let line = '';
  let heading = '';
  const cells: string[][] = [];
  let length = 0;
  let tags = 0;
  let isCut = false;
  // No part of the pattern runs past the next `<`, so an unclosed tag cannot make it scan the rest each time.
  for (const [token, style, text] of xml.matchAll(/<w:pStyle w:val="([^"<]*)"[^<>]*>|<w:t(?: [^<>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br(?: [^<>]*)?\/>|<\/w:p>|<w:tr[ >]|<\/w:tc>|<\/w:tr>/g)) {
    tags += 1;
    if (tags % WORD_TAGS_PER_TURN === 0) await nextTurn();
    length += (text?.length ?? 0) + 1;
    if (length > MAX_WORD_CHARS) {
      isCut = true;
      if (text !== undefined) line += decodeXml(text.slice(0, MAX_WORD_CHARS));
      break;
    }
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
  const result = cut(out.join('\n'));
  return { text: result.text, isCut: result.isCut || isCut };
};

/** A `|` inside a cell is written as in Markdown, so the columns stay apart. */
const rowText = (cells: string[]): string => `| ${cells.map((cell) => cell.replace(/\|/g, '\\|')).join(' | ')} |`;

const EXCEL_FAILURES: Readonly<Record<XlsxFailure, string>> = {
  notExcel: 'This is not an Excel file.',
  damaged: 'The file could not be read: it is damaged or protected by a password.',
  tooHeavy: 'The file could not be read: it is too large, or takes too much time or memory.',
};

const excelFileText = async (bytes: Buffer): Promise<DocumentText> => {
  // More than the text that is kept, so a cut text is known to be cut.
  const { sheets, isCut } = await readXlsx(bytes, { budget: DOCUMENT_MAX_TEXT_CHARS * 2 }).catch((error: unknown) => {
    throw error instanceof XlsxReadError ? new DocumentUnreadableError(EXCEL_FAILURES[error.reason]) : error;
  });
  const out: string[] = [];
  let length = 0;
  for (const sheet of sheets) {
    if (!sheet.isVisible) continue;
    out.push(`## ${sheet.name}`);
    for (const row of sheet.rows) {
      if (length > DOCUMENT_MAX_TEXT_CHARS) break;
      const values = row.map((value) => value.replace(/\s+/g, ' ').trim());
      if (!values.some(Boolean)) continue;
      const line = rowText(values);
      length += line.length;
      out.push(line);
    }
    out.push('');
  }
  const result = cut(out.join('\n'));
  return { text: result.text, isCut: result.isCut || isCut };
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
  if (mimeType === EXCEL_MIME_TYPE) return excelFileText(bytes);
  if (mimeType !== WORD_MIME_TYPE) return cut(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  try {
    const main = openZipWithinLimits(bytes, FILE_MANAGER_ZIP_LIMITS).getEntry('word/document.xml');
    if (!main) throw new DocumentUnreadableError('This is not a Word file.');
    // Only this part is unpacked, and never past the size it declares.
    if (main.header.size > MAX_UNPACKED_BYTES) throw new DocumentUnreadableError('The file could not be read: it is too large.');
    return await wordText(main.getData().toString('utf8'));
  } catch (error) {
    if (error instanceof DocumentUnreadableError) throw error;
    throw new DocumentUnreadableError('The file could not be read: it is damaged, protected by a password, or too large.');
  }
};
