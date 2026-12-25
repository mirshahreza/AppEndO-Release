import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { openZipWithinLimits, ZipLimitError } from '../../../core/archive/zipLimits';

/**
 * #327 R2, R5 — the cells of an Excel file. The one reader for files from outside: a few hundred bytes
 * can name ranges of millions of cells, so the file is opened in a thread of its own with a limit on
 * time and memory (as in `pdfText.ts`), and what is not needed for the values never reaches ExcelJS.
 */

const MB = 1024 * 1024;
const XLSX_ZIP_LIMITS = {
  maxEntries: 5_000,
  maxTotalBytes: 30 * MB,
  // The small total is the guard here; sheets full of alike rows pack extremely well.
  maxRatio: 1_100,
};
const TIME_LIMIT_MS = 30_000;
const MEMORY_LIMIT_MB = 768;
/** ExcelJS makes an object for every cell of a merged range. */
const MAX_MERGED_CELLS = 500_000;

export type XlsxFailure = 'notExcel' | 'damaged' | 'tooHeavy';
export class XlsxReadError extends Error {
  constructor(readonly reason: XlsxFailure) { super(reason); }
}

export type XlsxSheet = { name: string; isVisible: boolean; rows: string[][] };
export type XlsxContent = {
  sheets: XlsxSheet[];
  /** The size budget ended before the file did. */
  isCut: boolean;
};

/**
 * Plain JavaScript, because a thread started from the server bundle has no file of its own (as in
 * `isolateWorkerSource.ts`).
 */
const WORKER_SOURCE = String.raw`
const { parentPort, workerData } = require('worker_threads');
const hostRequire = require('module').createRequire(workerData.moduleBase);
const AdmZip = hostRequire('adm-zip');
class TooHeavy extends Error {}

// Removes every <tag>...</tag>, in one pass.
const dropElement = (xml, tag) => {
  let out = '';
  let copied = 0;
  let from = 0;
  for (;;) {
    const open = xml.indexOf('<' + tag, from);
    if (open < 0) break;
    from = open + tag.length + 1;
    if (!/[\s/>]/.test(xml[from] || '')) continue;
    const openEnd = xml.indexOf('>', from);
    if (openEnd < 0) break;
    let end = openEnd + 1;
    if (xml[openEnd - 1] !== '/') {
      const close = xml.indexOf('</' + tag, end);
      const closeEnd = close < 0 ? -1 : xml.indexOf('>', close);
      if (closeEnd < 0) break;
      end = closeEnd + 1;
    }
    out += xml.slice(copied, open);
    copied = end;
    from = end;
  }
  return out + xml.slice(copied);
};

const columnNumber = (letters) => {
  let number = 0;
  for (const letter of letters.toUpperCase()) number = number * 26 + letter.charCodeAt(0) - 64;
  return number;
};
const checkMergedRanges = (xml, state) => {
  for (const [tag] of xml.matchAll(/<mergeCell\s[^<>]*>/g)) {
    const range = /\sref\s*=\s*["']\s*([A-Z]{1,3})(\d{1,7})(?::([A-Z]{1,3})(\d{1,7}))?\s*["']/i.exec(tag);
    if (!range) throw new TooHeavy();
    if (!range[3]) continue;
    const columns = Math.abs(columnNumber(range[3]) - columnNumber(range[1])) + 1;
    state.merged += columns * (Math.abs(range[4] - range[2]) + 1);
    if (state.merged > workerData.maxMergedCells) throw new TooHeavy();
  }
};

// ExcelJS gets a new archive with only bytes that were measured, and without the parts that repeat a
// rule for every cell of a range. None of them holds a value: checks on input, colours, widths, names.
const cleanArchive = () => {
  const clean = new AdmZip();
  const state = { merged: 0 };
  for (const entry of new AdmZip(Buffer.from(workerData.bytes)).getEntries()) {
    if (entry.isDirectory) continue;
    let data = entry.getData();
    if (/worksheets\/[^/]*\.xml$/i.test(entry.entryName)) {
      let xml = data.toString('utf8');
      for (const tag of ['dataValidations', 'conditionalFormatting', 'extLst', 'cols']) xml = dropElement(xml, tag);
      checkMergedRanges(xml, state);
      data = Buffer.from(xml);
    } else if (/workbook\.xml$/i.test(entry.entryName)) {
      data = Buffer.from(dropElement(data.toString('utf8'), 'definedNames'));
    }
    clean.addFile(entry.entryName, data);
  }
  return clean.toBuffer();
};

const cellText = (cell) => {
  if (cell.isMerged && cell.master !== cell) return '';
  const raw = cell.value;
  const value = raw && typeof raw === 'object' && 'result' in raw ? raw.result : raw;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString().replace('T00:00:00.000Z', '').replace(/\.\d+Z$/, 'Z');
  }
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? String(cell.text) : String(value);
};

(async () => {
  const bytes = cleanArchive();
  const ExcelJS = hostRequire('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  let budget = workerData.budget;
  const sheets = [];
  for (const sheet of workbook.worksheets.slice(0, workerData.maxSheets)) {
    const rows = [];
    sheet.eachRow((row) => {
      if (budget < 0) return;
      const values = [];
      row.eachCell((cell, column) => {
        if (budget < 0) return;
        // Every cell costs one more than its text, the empty ones before it too.
        const text = cellText(cell);
        budget -= text.length + column - values.length;
        if (budget < 0) return;
        while (values.length < column - 1) values.push('');
        values.push(text);
      });
      if (values.length > 0) rows.push(values);
    });
    sheets.push({ name: sheet.name, isVisible: sheet.state === 'visible', rows });
  }
  parentPort.postMessage({ sheets, isCut: budget < 0 });
})().catch((error) => parentPort.postMessage({ failure: error instanceof TooHeavy ? 'tooHeavy' : 'damaged' }));
`;

const assertExcelArchive = (bytes: Buffer): void => {
  let hasWorkbook: boolean;
  try {
    hasWorkbook = openZipWithinLimits(bytes, XLSX_ZIP_LIMITS).getEntry('xl/workbook.xml') !== null;
  } catch (error) {
    throw new XlsxReadError(error instanceof ZipLimitError ? 'tooHeavy' : 'damaged');
  }
  if (!hasWorkbook) throw new XlsxReadError('notExcel');
};

const readInWorker = (bytes: Buffer, budget: number, maxSheets: number): Promise<XlsxContent> => new Promise((resolve, reject) => {
  const worker = new Worker(WORKER_SOURCE, {
    eval: true,
    workerData: {
      moduleBase: fileURLToPath(import.meta.url),
      bytes: Uint8Array.from(bytes),
      budget,
      maxSheets,
      maxMergedCells: MAX_MERGED_CELLS,
    },
    resourceLimits: { maxOldGenerationSizeMb: MEMORY_LIMIT_MB },
    // Nothing of the server's environment goes to the thread that opens the file.
    env: {},
  });
  const timer = setTimeout(() => finish(() => reject(new XlsxReadError('tooHeavy'))), TIME_LIMIT_MS);
  const finish = (settle: () => void): void => {
    clearTimeout(timer);
    void worker.terminate();
    settle();
  };
  worker.once('message', (message: XlsxContent | { failure: XlsxFailure }) => {
    finish(() => ('failure' in message ? reject(new XlsxReadError(message.failure)) : resolve(message)));
  });
  // The memory limit ends the thread with an error; a file must not end the server.
  worker.once('error', () => finish(() => reject(new XlsxReadError('tooHeavy'))));
  worker.once('exit', () => finish(() => reject(new XlsxReadError('tooHeavy'))));
});

let queue: Promise<unknown> = Promise.resolve();

/**
 * Reads the sheets in tab order. `budget` bounds the characters and cells returned. One file at a time,
 * so many uploads at once do not add up their memory. Throws `XlsxReadError`.
 */
export const readXlsx = async (
  bytes: Buffer,
  { budget, maxSheets = 1_000 }: { budget: number; maxSheets?: number },
): Promise<XlsxContent> => {
  assertExcelArchive(bytes);
  const turn = queue.then(() => readInWorker(bytes, budget, maxSheets));
  queue = turn.catch(() => undefined);
  return turn;
};
