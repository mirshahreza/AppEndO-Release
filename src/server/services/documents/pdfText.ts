import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { DOCUMENT_MAX_TEXT_CHARS } from '../../../shared/api/contracts/documents/types';
import { pdfText, type PdfGlyph } from './pdfLayout';

/**
 * #303 — the text of a PDF file. The file comes from outside, so it is opened in a thread of its own
 * with a limit on time and memory: a bad file can neither stop nor fill the server. Pictures are not
 * unpacked. A scanned page has no text here.
 */

const TIME_LIMIT_MS = 30_000;
const MEMORY_LIMIT_MB = 512;

export type PdfFailure = 'password' | 'damaged' | 'tooHeavy';
export class PdfReadError extends Error {
  constructor(readonly reason: PdfFailure) { super(reason); }
}

/**
 * Follows the drawing commands and notes where every glyph lands. Plain JavaScript, because a thread
 * started from the server bundle has no file of its own (as in `isolateWorkerSource.ts`).
 */
const WORKER_SOURCE = String.raw`
const { parentPort, workerData } = require('worker_threads');
const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const glyphsOf = (list, OPS, start, room) => {
  const glyphs = [];
  const stack = [];
  let block = 0;
  let textMatrix = [1, 0, 0, 1, 0, 0];
  let lineMatrix = textMatrix;
  let s = { ctm: start, size: 0, charSpacing: 0, wordSpacing: 0, scale: 1, leading: 0, rise: 0 };
  const save = () => { stack.push(s); s = { ...s }; };
  const restore = () => { if (stack.length) s = stack.pop(); };
  const move = (x, y) => { lineMatrix = multiply(lineMatrix, [1, 0, 0, 1, x, y]); textMatrix = lineMatrix; };
  const show = (items) => {
    for (const item of items) {
      if (item === null || item === undefined) continue;
      if (typeof item === 'number') { textMatrix = multiply(textMatrix, [1, 0, 0, 1, (-item / 1000) * s.size * s.scale, 0]); continue; }
      const width = (item.width / 1000) * s.size * s.scale;
      const m = multiply(s.ctm, multiply(textMatrix, [1, 0, 0, 1, 0, s.rise]));
      const along = Math.hypot(m[0], m[1]) * Math.sign(s.size || 1);
      // Quarter turns of the writing direction; the point is turned back so that the text runs to the right.
      const turn = ((Math.round(Math.atan2(m[1] * along, m[0] * along) / (Math.PI / 2)) % 4) + 4) % 4;
      const [x, y] = [[m[4], m[5]], [m[5], -m[4]], [-m[4], -m[5]], [-m[5], m[4]]][turn];
      if (item.unicode && glyphs.length < room) glyphs.push([item.unicode, x, y, Math.abs(width * along), Math.abs(s.size) * Math.hypot(m[2], m[3]), turn, block]);
      const spacing = (s.charSpacing + (item.isSpace ? s.wordSpacing : 0)) * s.scale;
      textMatrix = multiply(textMatrix, [1, 0, 0, 1, width + spacing, 0]);
    }
  };
  list.fnArray.forEach((fn, index) => {
    const args = list.argsArray[index] || [];
    switch (fn) {
      case OPS.save: save(); break;
      case OPS.restore: restore(); break;
      case OPS.transform: s.ctm = multiply(s.ctm, args); break;
      case OPS.paintFormXObjectBegin: save(); if (args[0]) s.ctm = multiply(s.ctm, args[0]); break;
      case OPS.paintFormXObjectEnd: restore(); break;
      case OPS.beginText: block += 1; textMatrix = [1, 0, 0, 1, 0, 0]; lineMatrix = textMatrix; break;
      case OPS.setFont: s.size = args[1]; break;
      case OPS.setCharSpacing: s.charSpacing = args[0]; break;
      case OPS.setWordSpacing: s.wordSpacing = args[0]; break;
      case OPS.setHScale: s.scale = args[0] / 100; break;
      case OPS.setLeading: s.leading = args[0]; break;
      case OPS.setTextRise: s.rise = args[0]; break;
      case OPS.setTextMatrix: lineMatrix = Array.from(args.length === 6 ? args : args[0]); textMatrix = lineMatrix; break;
      case OPS.moveText: move(args[0], args[1]); break;
      case OPS.setLeadingMoveText: s.leading = -args[1]; move(args[0], args[1]); break;
      case OPS.nextLine: move(0, -s.leading); break;
      case OPS.showText: show(args[0]); break;
      case OPS.nextLineShowText: move(0, -s.leading); show(args[0]); break;
      case OPS.nextLineSetSpacingShowText: s.wordSpacing = args[0]; s.charSpacing = args[1]; move(0, -s.leading); show(args[2]); break;
      default:
    }
  });
  return glyphs;
};
(async () => {
  const { getDocumentProxy, getResolvedPDFJS } = await import(workerData.library);
  const { OPS } = await getResolvedPDFJS();
  const pdf = await getDocumentProxy(workerData.bytes, { maxImageSize: 1, isEvalSupported: false, stopAtErrors: false, verbosity: 0 });
  const pages = [];
  let room = workerData.maxGlyphs;
  for (let number = 1; number <= pdf.numPages && room > 0; number += 1) {
    const page = await pdf.getPage(number);
    const glyphs = glyphsOf(await page.getOperatorList(), OPS, page.getViewport({ scale: 1 }).transform, room);
    room -= glyphs.length;
    pages.push(glyphs);
    page.cleanup();
  }
  parentPort.postMessage({ pages });
})().catch((error) => parentPort.postMessage({ failure: error && error.name === 'PasswordException' ? 'password' : 'damaged' }));
`;

const readGlyphs = (bytes: Buffer): Promise<PdfGlyph[][]> => new Promise((resolve, reject) => {
  const library = createRequire(import.meta.url).resolve('unpdf');
  const worker = new Worker(WORKER_SOURCE, {
    eval: true,
    // A little more than the text that is kept, so a cut text is known to be cut; spaces are often glyphs too.
    workerData: { library: pathToFileURL(library).href, bytes: Uint8Array.from(bytes), maxGlyphs: DOCUMENT_MAX_TEXT_CHARS * 1.5 },
    resourceLimits: { maxOldGenerationSizeMb: MEMORY_LIMIT_MB },
    // Nothing of the server's environment goes to the thread that opens the file.
    env: {},
  });
  const timer = setTimeout(() => finish(() => reject(new PdfReadError('tooHeavy'))), TIME_LIMIT_MS);
  const finish = (settle: () => void): void => {
    clearTimeout(timer);
    void worker.terminate();
    settle();
  };
  worker.once('message', (message: { pages: PdfGlyph[][] } | { failure: PdfFailure }) => {
    finish(() => ('pages' in message ? resolve(message.pages) : reject(new PdfReadError(message.failure))));
  });
  // The memory limit ends the thread with an error; a file must not end the server.
  worker.once('error', () => finish(() => reject(new PdfReadError('tooHeavy'))));
  worker.once('exit', () => finish(() => reject(new PdfReadError('tooHeavy'))));
});

let queue: Promise<unknown> = Promise.resolve();

/** One file at a time, so many uploads at once do not add up their memory. Empty when no page has text. */
export const readPdfText = async (bytes: Buffer): Promise<string> => {
  const turn = queue.then(() => readGlyphs(bytes));
  queue = turn.catch(() => undefined);
  return pdfText(await turn);
};
