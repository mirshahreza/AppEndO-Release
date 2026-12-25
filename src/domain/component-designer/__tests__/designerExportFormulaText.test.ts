import { describe, expect, it } from 'vitest';
import { buildDesignerCsvContent } from '../designerDataExport';
import { buildDesignerXlsxArrayBuffer } from '../designerExportFileBuilders';

const cell = (value: unknown): string =>
  buildDesignerCsvContent([{ a: value }], [{ key: 'a', label: 'A' }], { includeHeader: false }).slice(1);

async function xlsxCell(value: unknown): Promise<unknown> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await buildDesignerXlsxArrayBuffer([{ a: value }], [{ key: 'a', label: 'A' }], { includeHeader: false }));
  return book.worksheets[0].getCell('A1').value;
}

describe('formula text in exports', () => {
  it.each(['=1+1', ' =1+1', '\u00a0@SUM(A1)', '\n=1+1', '\uff1d1+1', '\uff0b1', '\uff0d1', '\uff20A1', '-1+cmd', '+1'])('keeps %j as text', async (value) => {
    expect(cell(value).replace(/^"/, '')).toMatch(/^'/);
    expect(await xlsxCell(value)).toMatch(/^'/);
  });

  it.each([[-5, '-5'], ['-12.50', '-12.50'], [-1e-7, '-1e-7']])('leaves the negative number %j alone', async (value, expected) => {
    expect(cell(value)).toBe(expected);
    expect(await xlsxCell(value)).toBe(value);
  });

  it('leaves ordinary text alone', () => {
    expect(cell('a = b')).toBe('a = b');
    expect(cell(' padded')).toBe(' padded');
  });
});
