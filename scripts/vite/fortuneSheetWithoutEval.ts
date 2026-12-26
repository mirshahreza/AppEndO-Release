import type { Plugin } from 'vite';

/**
 * #327 C5 — `insertRowCol` of FortuneSheet adds rows by building a function from text, which needs
 * `'unsafe-eval'` in the content policy. `arr` holds one JSON text per row, so the same call works on
 * the parsed rows.
 */
const REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
  ['new Function("d", "return d.unshift(".concat(arr.join(","), ")"))(d)', 'd.unshift.apply(d, arr.map(function (row) { return JSON.parse(row); }))'],
  ['new Function("d", "return d.splice(".concat(index, ", 0, ").concat(arr.join(","), ")"))(d)', 'd.splice.apply(d, [index, 0].concat(arr.map(function (row) { return JSON.parse(row); })))'],
  ['new Function("d", "return d.splice(".concat(index + 1, ", 0, ").concat(arr.join(","), ")"))(d)', 'd.splice.apply(d, [index + 1, 0].concat(arr.map(function (row) { return JSON.parse(row); })))'],
];

export const FORTUNE_SHEET_CORE = /@fortune-sheet\/core\/dist\/index\.esm\.js$/;

/** Fails when the library changed, so a new version cannot bring the text functions back unseen. */
export const removeFortuneSheetEval = (code: string): string => {
  const next = REPLACEMENTS.reduce((text, [from, to]) => {
    if (text.split(from).length !== 2) {
      throw new Error('@fortune-sheet/core changed: scripts/vite/fortuneSheetWithoutEval.ts no longer matches its insertRowCol.');
    }
    return text.replace(from, () => to);
  }, code);
  if (/\bnew Function\(/.test(next)) {
    throw new Error('@fortune-sheet/core builds a function from text in a new place; see scripts/vite/fortuneSheetWithoutEval.ts.');
  }
  return next;
};

export const fortuneSheetWithoutEval = (): Plugin => ({
  name: 'appendo-fortune-sheet-without-eval',
  apply: 'build',
  transform(code, id) {
    return FORTUNE_SHEET_CORE.test(id.replace(/\\/g, '/').split('?')[0] ?? '')
      ? { code: removeFortuneSheetEval(code), map: null }
      : null;
  },
});
