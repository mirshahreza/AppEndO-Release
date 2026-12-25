import AdmZip from 'adm-zip';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { EXCEL_MIME_TYPE, WORD_MIME_TYPE } from '../../../../shared/api/contracts/documents/types';
import { parseDocumentBlocks } from '../documentBlocks';
import { readDocumentText } from '../documentText';
import { toHtml, writeDocument } from '../documentWriter';

/** #203 — Word, Excel and PDF files: what is written can be read again, and a bad file does no harm. */

const REPORT = [
  '# گزارش هفتگی', 'فروش این هفته **خوب** بود.', '', '- کتاب', '- قلم', '', '1. اول', '2. دوم', '',
  '## فروش', '| کالا | تعداد | کد |', '|---|---|---|', '| کتاب | 1,250 | 0012 |', '| a \\| b | 3.5 | 09121234567 |',
].join('\n');

const zip = (files: Record<string, string>): Buffer => {
  const archive = new AdmZip();
  for (const [name, text] of Object.entries(files)) archive.addFile(name, Buffer.from(text));
  return archive.toBuffer();
};

describe('document files', () => {
  afterEach(() => { delete process.env.APPENDO_PDF_BROWSER; });

  it('writes a Word file from right to left and reads it back', async () => {
    const { bytes, mimeType } = await writeDocument('docx', 'گزارش هفتگی', REPORT);
    const { text } = await readDocumentText(bytes, mimeType);
    // The title stands once although the text starts with it too.
    expect(text.match(/گزارش هفتگی/g)).toHaveLength(1);
    expect(text).toContain('فروش این هفته خوب بود.');
    expect(text).toContain('## فروش');
    expect(text).toContain('| a \\| b | 3.5 | 09121234567 |');
    const xml = new AdmZip(bytes).readAsText('word/document.xml');
    expect(xml).toContain('<w:bidi/>');
    expect(xml).toContain('<w:bidiVisual/>');
  });

  it('writes each table to a sheet, with real numbers and codes left as they are', async () => {
    const { bytes, mimeType } = await writeDocument('xlsx', 'Report', `${REPORT}\n## فروش\n| x |\n|---|\n| 1 |`);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(bytes as unknown as ExcelJS.Buffer);
    expect(book.worksheets.map((sheet) => sheet.name)).toEqual(['فروش', 'فروش 2']);
    expect(book.worksheets[0]!.getCell('B2').value).toBe(1250);
    expect(book.worksheets[0]!.getCell('C2').value).toBe('0012');
    expect(book.worksheets[0]!.getCell('C3').value).toBe('09121234567');
    expect((await readDocumentText(bytes, mimeType)).text).toContain('| کتاب | 1250 | 0012 |');
    await expect(writeDocument('xlsx', 'Report', 'no table')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('puts text into the PDF page as text only, and says when the server cannot print', async () => {
    const html = toHtml('<b>x</b>', parseDocumentBlocks('<script>alert(1)</script> **<img src=x>**'), false);
    expect(html).not.toMatch(/<script|<img|<title><b>/);
    expect(html).toContain("default-src 'none'");
    process.env.APPENDO_PDF_BROWSER = 'no-such-browser';
    await expect(writeDocument('pdf', 'x', 'y')).rejects.toMatchObject({ statusCode: 503 });
  });

  it('leaves out deleted text and keeps a table inside a cell in that cell', async () => {
    const cell = (text: string): string => `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
    const xml = `<w:document><w:body><w:p><w:r><w:t xml:space="preserve">A &amp; B </w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p>
      <w:tbl><w:tr>${cell('1')}<w:tc><w:tbl><w:tr>${cell('2')}${cell('3')}</w:tr></w:tbl><w:p/></w:tc></w:tr></w:tbl></w:body></w:document>`;
    expect((await readDocumentText(zip({ 'word/document.xml': xml }), WORD_MIME_TYPE)).text).toBe('A & B\n| 1 | 2 \\| 3 |');
  });

  it('refuses a broken file, a wrong one, and one that unpacks to far too much', async () => {
    await expect(readDocumentText(Buffer.from('not a zip'), WORD_MIME_TYPE)).rejects.toThrow('could not be read');
    await expect(readDocumentText(zip({ 'a.txt': 'x' }), WORD_MIME_TYPE)).rejects.toThrow('not a Word file');
    await expect(readDocumentText(zip({ 'a.txt': 'x' }), EXCEL_MIME_TYPE)).rejects.toThrow('not an Excel file');
    const bomb = 'a'.repeat(31 * 1024 * 1024);
    await expect(readDocumentText(zip({ 'word/document.xml': bomb }), WORD_MIME_TYPE)).rejects.toThrow('too large');
    await expect(readDocumentText(zip({ 'xl/workbook.xml': '<x/>', 'xl/other.xml': bomb }), EXCEL_MIME_TYPE)).rejects.toThrow('too large');
  });

  it('reads an Excel file whose rules name whole columns, and refuses one that merges millions of cells', async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Data');
    sheet.addRow(['name', 'when', 'sum']);
    sheet.addRow(['Ada', new Date('2026-01-02T00:00:00Z'), { formula: '1+1', result: 2 }]);
    sheet.addRow([{ richText: [{ text: 'rich ' }, { text: 'text' }] }]);
    sheet.mergeCells('A3:B3');
    const hidden = book.addWorksheet('Hidden');
    hidden.state = 'hidden';
    hidden.addRow(['secret']);
    const plain = Buffer.from(await book.xlsx.writeBuffer());
    const withSheetPart = (part: string): Buffer => {
      const archive = new AdmZip(plain);
      const name = 'xl/worksheets/sheet1.xml';
      const xml = archive.readAsText(name);
      const next = xml.includes('<mergeCells') ? xml.replace(/<mergeCells.*<\/mergeCells>/, part) : '';
      expect(next).toContain(part);
      archive.updateFile(name, Buffer.from(next));
      return archive.toBuffer();
    };

    const { text } = await readDocumentText(plain, EXCEL_MIME_TYPE);
    expect(text).toBe('## Data\n| name | when | sum |\n| Ada | 2026-01-02 | 2 |\n| rich text |  |');

    // ExcelJS alone makes an object for each of the 17 billion cells of these ranges.
    const started = Date.now();
    const rules = '<dataValidations count="1"><dataValidation type="whole" sqref="A1:XFD1048576"><formula1>1</formula1></dataValidation></dataValidations>';
    expect((await readDocumentText(withSheetPart(rules), EXCEL_MIME_TYPE)).text).toContain('| Ada | 2026-01-02 | 2 |');
    for (const ref of ['"A1:XFD1048576"', "'A1:XFD1048576'", '"A1&#58;XFD1048576"']) {
      await expect(readDocumentText(withSheetPart(`<mergeCells><mergeCell ref=${ref}/></mergeCells>`), EXCEL_MIME_TYPE)).rejects.toThrow('too large');
    }
    expect(Date.now() - started).toBeLessThan(15_000);
  }, 30_000);

  it('reads a Word file with unclosed tags in a short time', async () => {
    const started = Date.now();
    await readDocumentText(zip({ 'word/document.xml': '<w:t '.repeat(200_000) }), WORD_MIME_TYPE);
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it('cuts a very long text and says so', async () => {
    expect(await readDocumentText(Buffer.from('short'), 'text/plain')).toEqual({ text: 'short', isCut: false });
    const long = await readDocumentText(Buffer.from('x'.repeat(300_001)), 'text/plain');
    expect([long.text.length, long.isCut]).toEqual([300_000, true]);
  });
});
