/**
 * Excel import on the server: the first sheet becomes rows. The file is read by the shared reader
 * (`services/documents/xlsxReader.ts`), which needs the parts every real .xlsx has.
 */
import { describe, expect, it } from 'vitest';
import AdmZip from 'adm-zip';
import { guessTabularColumnSchema } from '../csvExcelImport';
import { parseXlsxBufferToRows } from '../../../server/domain/component-designer/import/xlsxImport';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const DOCUMENT_RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';

const xlsx = (sheetXml: string): Buffer => {
  const zip = new AdmZip();
  const files = {
    'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${DOCUMENT_RELS}"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PACKAGE_RELS}"><Relationship Id="rId1" Type="${DOCUMENT_RELS}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': sheetXml,
  };
  for (const [name, text] of Object.entries(files)) zip.addFile(name, Buffer.from(text, 'utf8'));
  return zip.toBuffer();
};

describe('Phase 51.2 — Excel OOXML parser (node)', () => {
  it('parses a minimal OOXML xlsx with inlineStr cells into row objects + schema', async () => {
    const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
      + `<sheetData>`
      + `<row r="1">`
      + `<c r="A1" t="inlineStr"><is><t>id</t></is></c>`
      + `<c r="B1" t="inlineStr"><is><t>name</t></is></c>`
      + `<c r="C1" t="inlineStr"><is><t>score</t></is></c>`
      + `</row>`
      + `<row r="2">`
      + `<c r="A2" t="inlineStr"><is><t>1</t></is></c>`
      + `<c r="B2" t="inlineStr"><is><t>Ada</t></is></c>`
      + `<c r="C2" t="inlineStr"><is><t>9.5</t></is></c>`
      + `</row>`
      + `<row r="3">`
      + `<c r="A3" t="inlineStr"><is><t>2</t></is></c>`
      + `<c r="B3" t="inlineStr"><is><t>Grace</t></is></c>`
      + `<c r="C3" t="inlineStr"><is><t>8</t></is></c>`
      + `</row>`
      + `</sheetData></worksheet>`;

    const parsed = await parseXlsxBufferToRows(xlsx(sheetXml));
    expect(parsed).toEqual([
      { id: '1', name: 'Ada', score: '9.5' },
      { id: '2', name: 'Grace', score: '8' },
    ]);
    const schema = guessTabularColumnSchema(parsed);
    expect(schema.find((column) => column.name === 'id')?.inferredType).toBe('number');
    expect(schema.find((column) => column.name === 'name')?.inferredType).toBe('string');
    expect(schema.find((column) => column.name === 'score')?.inferredType).toBe('number');
  });

  it('names an empty header and refuses what is not an Excel file or needs too much', async () => {
    const cell = (ref: string, text: string): string => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;
    const sheet = (rows: string, rest = ''): Buffer => xlsx(`<worksheet xmlns="${MAIN}"><sheetData>${rows}</sheetData>${rest}</worksheet>`);
    expect(await parseXlsxBufferToRows(sheet(`<row r="1">${cell('B1', 'b')}</row><row r="2">${cell('A2', 'x')}</row>`)))
      .toEqual([{ column_1: 'x', b: '' }]);
    await expect(parseXlsxBufferToRows(Buffer.from('nothing like a zip file'))).rejects.toThrow('could not be read');
    await expect(parseXlsxBufferToRows(sheet(`<row r="1">${cell('A1', 'a')}</row>`, '<mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells>')))
      .rejects.toThrow('too large');
  });
});
