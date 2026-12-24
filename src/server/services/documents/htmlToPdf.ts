import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { logger } from '../../../core/logging/Logger';
import { HttpError } from '../../errors/HttpError';

/**
 * #203 — prints a page to PDF with the browser that is on the server (Edge comes with Windows).
 * Persian and Arabic letters join and run right to left only through a real text engine, which the
 * PDF library here is not. The page must be our own, with every value escaped.
 */

const run = promisify(execFile);
const TIMEOUT_MS = 60_000;

const candidates = (): string[] => {
  const chosen = process.env.APPENDO_PDF_BROWSER?.trim();
  if (chosen) return [chosen];
  if (process.platform === 'win32') {
    return [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].flatMap((root) => (root ? [
      path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ] : []));
  }
  return [
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
};

export const findPdfBrowser = (): string | null => candidates().find((file) => existsSync(file)) ?? null;

/** The browser's arguments. As root (a container, mostly) Chrome refuses to start with its sandbox on; the page is only our own escaped text. */
export const pdfBrowserArgs = (folder: string, source: string, target: string, isRoot = process.getuid?.() === 0): string[] => [
  '--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  ...(isRoot ? ['--no-sandbox'] : []),
  `--user-data-dir=${path.join(folder, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${target}`, pathToFileURL(source).href,
];

const print = async (browser: string, html: string): Promise<Buffer> => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'appendo-pdf-'));
  try {
    const source = path.join(folder, 'page.html');
    const target = path.join(folder, 'page.pdf');
    await fs.writeFile(source, html, 'utf8');
    await run(browser, pdfBrowserArgs(folder, source, target), { timeout: TIMEOUT_MS, windowsHide: true });
    return await fs.readFile(target);
  } finally {
    // The browser may still hold its profile for a moment.
    await fs.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
  }
};

/** One at a time: each print starts a browser. */
let last: Promise<unknown> = Promise.resolve();

export const htmlToPdf = async (html: string): Promise<Buffer> => {
  const browser = findPdfBrowser();
  if (!browser) throw new HttpError(503, 'This server cannot make a PDF: no Edge or Chrome was found on it. Make a Word file instead.');
  const mine = last.catch(() => undefined).then(() => print(browser, html));
  last = mine;
  try {
    return await mine;
  } catch (error) {
    logger.warn('HtmlToPdf', 'A PDF was not made', { browser, error: error instanceof Error ? error.message : String(error) });
    throw new HttpError(503, 'The PDF could not be made on this server. Make a Word file instead.');
  }
};
