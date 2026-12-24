/**
 * #303 — puts the glyphs of a PDF page back into readable text. A PDF holds drawn shapes, not
 * sentences: Persian and Arabic glyphs lie in the order seen on the page (left to right), often as
 * joined shapes, without the ZWNJ, and with brackets as drawn. Here they become lines in reading
 * order. A ligature ("لا") stays one unit, so its letters never swap places.
 */

/** Text, left edge, baseline (both turned so that the text runs to the right), width, font size, quarter turns, text object. */
export type PdfGlyph = [text: string, x: number, y: number, width: number, size: number, turn: number, block: number];

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const DIGIT = /\p{N}/u;
const LETTER = /\p{L}/u;
const MARK = /^\p{M}+$/u;
const ZWNJ = '\u200c';
const MIRRORED: Readonly<Record<string, string>> = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '«': '»', '»': '«', '<': '>', '>': '<' };
const OPENING = '([{«';
const CLOSING = ')]}»';

/** Wider than this many font sizes between two glyphs: the next column of a table. */
const COLUMN_GAP = 1.5;
const WORD_GAP = 0.17;
/** Room a drawn space takes. The widths a PDF gives for its letters are not always right, so they do not count here. */
const DRAWN_SPACE_GAP = 0.06;

// ── Joined shapes ──
type Shape = 'isolated' | 'final' | 'initial' | 'medial';
const shapeOf = new Map<string, Shape>();
/** Letters that join to the next one. Only after these can a ZWNJ stand. */
const joinsNext = new Set<string>();
{
  // Unicode lists the shapes of a letter in a row: isolated, final and, when it joins the next, initial and medial.
  const ranges = [[0xfb50, 0xfbb1], [0xfbd3, 0xfbe9], [0xfbfc, 0xfbff], [0xfe80, 0xfef4]] as const;
  for (const [from, to] of ranges) {
    for (let code = from; code <= to;) {
      const letter = String.fromCharCode(code).normalize('NFKC');
      let count = 1;
      while (code + count <= to && String.fromCharCode(code + count).normalize('NFKC') === letter) count += 1;
      (['isolated', 'final', 'initial', 'medial'] as const).slice(0, count).forEach((shape, index) => shapeOf.set(String.fromCharCode(code + index), shape));
      if (count === 4) joinsNext.add(letter);
      code += count;
    }
  }
}

type Kind = 'rtl' | 'ltr' | 'digit' | 'neutral' | 'space' | 'column';
type Cell = { text: string; kind: Kind; block: number; left: number; right: number; size: number; zwnjBefore?: boolean };

const kindOf = (text: string): Kind => {
  if (!text.trim()) return 'space';
  if (DIGIT.test(text)) return 'digit';
  if (RTL.test(text) && LETTER.test(text)) return 'rtl';
  return LETTER.test(text) ? 'ltr' : 'neutral';
};

/** The glyphs of one line from left to right, with a cell for every gap between words. */
const cellsOf = (glyphs: PdfGlyph[]): Cell[] => {
  const bases: Cell[] = [];
  const marks: PdfGlyph[] = [];
  for (const glyph of glyphs) {
    const mark = glyph[0].normalize('NFKC').trim();
    if (MARK.test(mark)) marks.push([mark, glyph[1], glyph[2], glyph[3], glyph[4], glyph[5], glyph[6]]);
    else bases.push({ text: glyph[0], kind: kindOf(glyph[0]), block: glyph[6], left: glyph[1], right: glyph[1] + glyph[3], size: glyph[4] });
  }
  // A space that starts where a letter starts stands before it.
  const place = (cell: Cell): number => cell.left - (cell.kind === 'space' ? 0.03 * cell.size : 0);
  bases.sort((a, b) => place(a) - place(b));
  for (const [text, x, , width] of marks) {
    // A mark belongs to the letter it is drawn over.
    const center = x + width / 2;
    let low = 0;
    let high = bases.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (bases[middle]!.left <= center) low = middle;
      else high = middle - 1;
    }
    if (bases[low]) bases[low]!.text += text;
  }
  const cells: Cell[] = [];
  let last: Cell | null = null;
  let space: Cell | null = null;
  for (const base of bases) {
    if (base.kind === 'space') {
      if (last) space ??= base;
      continue;
    }
    if (last) {
      // The same glyph printed twice in one place is how some programs make bold.
      if (last.text === base.text && Math.abs(base.left - last.left) < 0.05 * base.size) continue;
      const gap = (base.left - last.right) / Math.max(base.size, last.size, 0.01);
      if (gap > COLUMN_GAP) cells.push({ ...base, text: ' | ', kind: 'column' });
      else if (gap > WORD_GAP || (space && (base.left - space.left) / base.size > DRAWN_SPACE_GAP)) cells.push({ ...base, text: ' ', kind: 'space' });
      // A space that takes no room is how a font without a ZWNJ shows one. The letter on the left is read last.
      else if (space) last.zwnjBefore = true;
    }
    cells.push(base);
    last = base;
    space = null;
  }
  return cells;
};

/** Cells between two right-to-left ones, in reading order: Latin words and each number keep their direction. */
const readNeutralRun = (run: Cell[]): Cell[] => {
  const strong = (cell: Cell): boolean => cell.kind === 'ltr' || cell.kind === 'digit';
  const out: Cell[] = [];
  let end = run.length;
  while (end > 0) {
    if (!strong(run[end - 1]!)) {
      out.push(run[end - 1]!);
      end -= 1;
      continue;
    }
    let start = end - 1;
    let hasLetter = run[start]!.kind === 'ltr';
    for (let index = start - 1; index >= 0 && run[index]!.kind !== 'column'; index -= 1) {
      // Two numbers with a space between them stand from right to left; words, also with a number after them, do not.
      if (run[index]!.kind === 'space' && !hasLetter && run[index - 1]?.kind !== 'ltr') break;
      if (strong(run[index]!)) start = index;
      hasLetter ||= run[index]!.kind === 'ltr';
    }
    const part = run.slice(start, end);
    // Word draws "1402/35" piece by piece from the right: the order of drawing is then the order of reading.
    out.push(...(part[0]!.block > part.at(-1)!.block ? part.sort((a, b) => a.block - b.block) : part));
    end = start;
  }
  return out;
};

const readRightToLeft = (cells: Cell[]): Cell[] => {
  const out: Cell[] = [];
  let end = cells.length;
  while (end > 0) {
    let start = end;
    while (start > 0 && cells[start - 1]!.kind !== 'rtl') start -= 1;
    out.push(...readNeutralRun(cells.slice(start, end)));
    if (start > 0) out.push(cells[start - 1]!);
    end = start - 1;
  }
  return out;
};

const readLeftToRight = (cells: Cell[]): Cell[] => {
  const out: Cell[] = [];
  let index = 0;
  while (index < cells.length) {
    if (cells[index]!.kind !== 'rtl') {
      out.push(cells[index]!);
      index += 1;
      continue;
    }
    let end = index + 1;
    for (let next = end; next < cells.length && cells[next]!.kind !== 'ltr' && cells[next]!.kind !== 'column'; next += 1) {
      if (cells[next]!.kind === 'rtl') end = next + 1;
    }
    out.push(...readRightToLeft(cells.slice(index, end)));
    index = end;
  }
  return out;
};

/** Words, not letters: one long Latin name does not turn a Persian line around. */
const countWords = (cells: Cell[], kind: Kind): number => cells.reduce((sum, cell, index) => sum + (cell.kind === kind && cells[index - 1]?.kind !== kind ? 1 : 0), 0);

/** A word broken by a ZWNJ: the shapes do not join although the letter could, or Word started a new piece of text there. */
const hasZwnjBetween = (cells: Cell[], index: number): boolean => {
  const before = cells[index]!;
  const after = cells[index + 1];
  if (before.kind !== 'rtl' || after?.kind !== 'rtl') return false;
  const last = before.text.replace(/\p{M}/gu, '').at(-1) ?? '';
  if (!joinsNext.has(last.normalize('NFKC'))) return false;
  if (after.zwnjBefore) return true;
  const shape = shapeOf.get(last);
  const next = shapeOf.get(after.text[0]!);
  if (shape || next) return shape === 'isolated' || shape === 'final' || (!shape && (next === 'initial' || next === 'isolated'));
  const inside = (at: number, block: number): boolean => cells[at]?.kind === 'rtl' && cells[at]!.block === block;
  // One letter alone in its text object says nothing: some programs place every letter by itself.
  return before.block !== after.block && inside(index - 1, before.block) && inside(index + 2, after.block);
};

const lineText = (cells: Cell[], mirror: boolean): string => {
  let text = '';
  cells.forEach((cell, index) => {
    text += mirror && cell.kind === 'neutral' ? MIRRORED[cell.text] ?? cell.text : cell.text;
    if (hasZwnjBetween(cells, index)) text += ZWNJ;
  });
  // After Arabic letters a browser puts the parts of 021-88776655 from right to left.
  return text.replace(/ {2,}/g, ' ').replace(/(?<![\p{N}-])(\p{N}{5,})-([0٠۰]\p{N}{1,3})(?![\p{N}-])/gu, '$2-$1').trim();
};

/** Below zero when the brackets of a right-to-left line close before they open: they are stored as drawn. */
const bracketVote = (cells: Cell[]): number => {
  const first = cells.find((cell) => cell.kind === 'neutral' && (OPENING.includes(cell.text) || CLOSING.includes(cell.text)));
  if (!first) return 0;
  return OPENING.includes(first.text) ? 1 : -1;
};

/** Letters as people type them. Some Persian fonts name their heh and digits after other languages. */
const cleanLetters = (text: string): string => {
  const plain = text.normalize('NFKC').replace(/\u0640/g, '');
  if (!/[\u06a9\u06cc\u067e\u0686\u06af]/.test(plain) || /[\u0679\u0688\u0691\u06ba\u06d2\u06d5]/.test(plain)) return plain;
  return plain.replace(/\u06be/g, '\u0647').replace(/\u064a/g, '\u06cc').replace(/\u0643/g, '\u06a9').replace(/[\u0660-\u0669]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 0x90));
};

export const pdfText = (pages: PdfGlyph[][]): string => {
  const lines: Array<{ cells: Cell[]; isRtl: boolean; gapBefore: boolean }> = [];
  for (const page of pages) {
    const rows: PdfGlyph[][] = [];
    for (const glyph of page) {
      const previous = rows.at(-1)?.at(-1);
      // The order of drawing is kept between lines: the columns of a page are drawn one after the other.
      if (previous && previous[5] === glyph[5] && Math.abs(previous[2] - glyph[2]) <= 0.4 * Math.max(previous[4], glyph[4])) rows.at(-1)!.push(glyph);
      else rows.push([glyph]);
    }
    const all = rows.map((row) => ({ cells: cellsOf(row), y: row[0]![2], size: row[0]![4] })).filter((row) => row.cells.length > 0);
    const rtlWords = all.reduce((sum, row) => sum + countWords(row.cells, 'rtl'), 0);
    const isRtlPage = rtlWords > 0 && rtlWords >= all.reduce((sum, row) => sum + countWords(row.cells, 'ltr'), 0);
    all.forEach(({ cells, y, size }, index) => {
      const rtl = countWords(cells, 'rtl');
      const words = rtl + countWords(cells, 'ltr');
      const isRtl = words === 0 ? isRtlPage : rtl / words >= (isRtlPage ? 0.2 : 0.5);
      const above = all[index - 1];
      lines.push({ cells: isRtl ? readRightToLeft(cells) : readLeftToRight(cells), isRtl, gapBefore: !above || Math.abs(y - above.y) > 1.9 * Math.max(size, above.size) });
    });
  }
  const mirror = lines.reduce((sum, line) => sum + (line.isRtl ? bracketVote(line.cells) : 0), 0) < 0;
  return cleanLetters(lines.map((line) => `${line.gapBefore ? '\n' : ''}${lineText(line.cells, mirror && line.isRtl)}`).join('\n')).trim();
};
