import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { PDF_MIME_TYPE } from '../../../../shared/api/contracts/documents/types';
import { readDocumentText } from '../documentText';
import { pdfText, type PdfGlyph } from '../pdfLayout';

/** #303 — text of PDF files: what is drawn on the page comes back as people wrote it. */

/** Text objects of one line, each `[left edge, glyphs from left to right]`; every glyph is 5 wide at size 10, a space 3. */
const line = (objects: Array<[number, string[]]>, y = 100, firstBlock = 1): PdfGlyph[] => objects.flatMap(([left, glyphs], index) => {
  let x = left;
  return glyphs.map((text): PdfGlyph => {
    const width = text === ' ' ? 3 : 5;
    x += width;
    return [text, x - width, y, width, 10, 0, firstBlock + index];
  });
});
const drawn = (...text: string[]): string[] => text.flatMap((part) => [...part]);
const read = (...lines: PdfGlyph[][]): string => pdfText([lines.flat()]);

describe('PDF layout', () => {
  it('keeps the letters of a ligature in their order', () => {
    expect(read(line([[0, ['م', 'لا', 'س']]]))).toBe('سلام');
    expect(read(line([[0, ['ﻡ', 'ﻼ', 'ﺳ']]]))).toBe('سلام');
  });

  it('puts a ZWNJ back where the shapes do not join, where Word starts a new piece, and where a space takes no room', () => {
    expect(read(line([[0, drawn('ﺩﻮﺷ', 'ﯽﻣ')]]))).toBe('می‌شود');
    expect(read(line([[15, drawn('یم')], [0, drawn('دوش')]]))).toBe('می‌شود');
    const space: PdfGlyph = [' ', 15, 100, 3, 10, 0, 1];
    expect(read([...line([[0, drawn('دوش', 'یم')]]), space])).toBe('می‌شود');
    // Letters placed one by one say nothing about a ZWNJ.
    expect(read(line([[10, ['م']], [5, ['ی']], [0, ['ز']]]))).toBe('میز');
  });

  it('keeps numbers and Latin words from left to right inside a right-to-left line', () => {
    expect(read(line([[0, drawn('تسا', ' ', 'Windows 11', ' ', 'لدم')]]))).toBe('مدل Windows 11 است');
    expect(read(line([[0, drawn('زور', ' ', '10', ' ', 'ات', ' ', '5')]]))).toBe('5 تا 10 روز');
    expect(read(line([[0, drawn('88776655-021', ' ', 'نفلت')]]))).toBe('تلفن 021-88776655');
    // Word draws a date piece by piece from the right.
    expect(read(line([[60, drawn('خیرات')], [37, drawn('1405')], [32, ['/']], [22, drawn('02')], [17, ['/']], [7, drawn('30')]]))).toBe('تاریخ 1405/02/30');
  });

  it('turns brackets only in files that store them as drawn', () => {
    expect(read(line([[0, drawn('(HR)', ' ', 'شخب')]]))).toBe('بخش (HR)');
    expect(read(line([[0, drawn(')HR(', ' ', 'شخب')]]))).toBe('بخش (HR)');
  });

  it('keeps columns of a table and columns of a page apart', () => {
    expect(read(line([[60, drawn('دک')], [0, drawn('A-01')]]))).toBe('کد | A-01');
    // The first column is drawn whole before the second one, on the same heights.
    expect(read(line([[100, drawn('کی')]], 100), line([[100, drawn('ود')]], 112), line([[0, drawn('هس')]], 100))).toBe('یک\nدو\nسه');
  });

  it('leaves English text and Arabic letters alone', () => {
    expect(read(line([[0, drawn('One', ' ', 'word', ' ', 'مﻼﺳ', ' ', 'inside.')]]))).toBe('One word سلام inside.');
    expect(read(line([[0, drawn('٣٠', ' ', 'يبرع')]]))).toBe('عربي ٣٠');
  });
});

describe('PDF files', () => {
  const persian = fs.readFileSync(path.join(__dirname, 'fixtures/persian-chrome.pdf'));

  it('reads a Persian file printed by a browser', async () => {
    const { text, isCut } = await readDocumentText(persian, PDF_MIME_TYPE);
    expect(isCut).toBe(false);
    expect(text).toContain('این متن فارسی است و باید از راست به چپ باشد.');
    expect(text).toContain('فروردین | 1200');
  });

  it('says why a file cannot be read', async () => {
    const empty = await PDFDocument.create();
    empty.addPage();
    await expect(readDocumentText(Buffer.from(await empty.save()), PDF_MIME_TYPE)).rejects.toThrow('probably scanned');
    await expect(readDocumentText(persian.subarray(0, 9000), PDF_MIME_TYPE)).rejects.toThrow('damaged');
    await expect(readDocumentText(Buffer.from('hello'), PDF_MIME_TYPE)).rejects.toThrow('not a PDF file');
  });
});
