import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import AdmZip from 'adm-zip';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FILE_MANAGER_ZIP_LIMITS, openZipWithinLimits, ZipLimitError } from '../../core/archive/zipLimits';
import { resetIsolatePoolForTests, runInIsolate } from '../../core/api/isolate/isolatePool';
import { EXCEL_MIME_TYPE, WORD_MIME_TYPE } from '../../shared/api/contracts/documents/types';
import { applyBaseMiddleware } from '../app';
import { readDocumentText } from '../services/documents/documentText';
import { readXlsx } from '../services/documents/xlsxReader';
import { validateJsonSchema } from '../utils/jsonSchemaValidate';
import { sanitizeRequestPayloadForLog } from '../utils/httpLogging';
import { uploadArray } from '../utils/uploadStorage';

/**
 * #327, wave 2 — while one caller sends what used to stop the server, everybody else must still be
 * answered. Each case measures the longest time in which this process could do nothing else.
 */
const MAX_STALL_MS = 1000;
const MB = 1024 * 1024;

const longestStall = async (run: () => unknown): Promise<number> => {
  const delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  // The meter needs a turn of the loop before and after the work.
  await sleep(30);
  try {
    await run();
  } finally {
    await sleep(30);
    delay.disable();
  }
  return delay.max / 1e6;
};

const zipOf = (files: Array<[name: string, data: string | Buffer]>): Buffer => {
  const zip = new AdmZip();
  for (const [name, data] of files) zip.addFile(name, Buffer.from(data as string));
  return zip.toBuffer();
};

describe('one request does not hold the event loop (#327, wave 2)', () => {
  let server: Server;
  let base = '';

  beforeAll(async () => {
    const app = express();
    applyBaseMiddleware(app, {
      resolveHttpMethodLogId: (req) => `HTTP ${req.method}`,
      sanitizeClientPayloadForLog: sanitizeRequestPayloadForLog,
      apiGuard: (req, _res, next) => {
        if (!req.path.startsWith('/public')) req.auth = { userId: 1, email: 'u@example.test', role: 'USER', roles: ['USER'] };
        next();
      },
    });
    app.post('/api/files', uploadArray('files', 3, { maxFileBytes: MB }), (_req, res) => { res.json({}); });
    // A failed request also writes its body to the log.
    app.post('/api/public/fails', (_req, res) => { res.status(400).json({}); });
    app.use((_req, res) => { res.json({}); });
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await post('/api/public/x', '{}');
  });
  afterAll(async () => {
    await new Promise((resolve) => { server.close(resolve); });
    await resetIsolatePoolForTests();
  });

  const post = async (path: string, body: string | Buffer, headers: Record<string, string> = {}): Promise<number> => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      body: typeof body === 'string' ? body : new Uint8Array(body),
      headers: { 'content-type': 'application/json', ...headers },
    });
    await response.arrayBuffer();
    return response.status;
  };

  it('the meter sees a block', async () => {
    expect(await longestStall(() => {
      const end = performance.now() + 300;
      while (performance.now() < end);
    })).toBeGreaterThan(250);
  });

  it('R1: a small packed body that unpacks to 90 MB', async () => {
    const packed = gzipSync(JSON.stringify(Array.from({ length: 90 }, () => 'x'.repeat(MB))));
    expect(packed.length).toBeLessThan(100_000);
    expect(await longestStall(async () => {
      expect(await post('/api/public/x', packed, { 'content-encoding': 'gzip' })).toBe(415);
    })).toBeLessThan(MAX_STALL_MS);
  });

  it('R1: a body far over the limit, and one that is nested as deep as it is long', async () => {
    const large = `[${'{"a":[]},'.repeat((60 * MB) / 9)}{}]`;
    expect(await longestStall(async () => { expect(await post('/api/public/x', large)).toBe(413); })).toBeLessThan(MAX_STALL_MS);
    expect(await longestStall(async () => { expect(await post('/api/public/x', '['.repeat(4 * MB))).toBe(413); })).toBeLessThan(MAX_STALL_MS);
  });

  it('R1: a body of very many different keys, read or refused', async () => {
    const manyKeys = (count: number) => `{${Array.from({ length: count }, (_, index) => `"k${index}":{}`).join(',')}}`;
    const read = manyKeys(240_000);
    expect(await longestStall(async () => { expect(await post('/api/public/x', read)).toBe(200); })).toBeLessThan(MAX_STALL_MS);
    expect(await longestStall(async () => { expect(await post('/api/public/fails', read)).toBe(400); })).toBeLessThan(MAX_STALL_MS);
    const refused = manyKeys(1_300_000);
    expect(refused.length).toBeLessThan(20 * MB);
    expect(await longestStall(async () => { expect(await post('/api/component-designer/drafts', refused)).toBe(413); })).toBeLessThan(MAX_STALL_MS);
  });

  it('R2, R5: Excel files that name millions of cells', async () => {
    const sheet = (part: string): Buffer => zipOf([
      ['xl/workbook.xml', '<workbook xmlns:r="r"><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
      ['xl/worksheets/sheet1.xml', `<worksheet>${part}</worksheet>`],
    ]);
    const files = [
      '<sheetData/><mergeCells><mergeCell ref="A1:XFD400"/></mergeCells>',
      '<sheetData/><mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells>',
      '<sheetData/><dataValidations><dataValidation type="whole" sqref="A1:XFD1048576"><formula1>1</formula1></dataValidation></dataValidations>',
      '<sheetData><row r="1"><c r="ZZZZZ1"><v>1</v></c></row></sheetData>',
      `<sheetData>${'<row '.repeat(200_000)}</sheetData>`,
    ].map(sheet);
    for (const file of files) {
      // Read or refused, both are fine here: only the wait of the others counts.
      expect(await longestStall(() => readXlsx(file, { budget: 100_000 }).catch(() => undefined))).toBeLessThan(MAX_STALL_MS);
    }
    expect(await longestStall(() => readDocumentText(files[1]!, EXCEL_MIME_TYPE).catch(() => undefined))).toBeLessThan(MAX_STALL_MS);
  });

  it('a Word file with 40,000 unclosed tags', async () => {
    const file = zipOf([['word/document.xml', '<w:t '.repeat(40_000)]]);
    expect(await longestStall(() => readDocumentText(file, WORD_MIME_TYPE))).toBeLessThan(MAX_STALL_MS);
  });

  it('a Word file of small size and nearly 30 MB of tags or text', async () => {
    const noise = randomBytes(400_000);
    const word = (part: string, end = '') => zipOf([
      ['word/document.xml', `<w:t>start</w:t></w:p>${part.repeat(Math.floor((28 * MB) / part.length))}${end}`],
      // Without it the archive is refused as too dense.
      ['noise.bin', noise],
    ]);
    for (const file of [word('<w:t>a</w:t></w:p>'), word('<w:tr '), word('<w:tab/>'), zipOf([['word/document.xml', `<w:t>start${'&amp;'.repeat(5_600_000)}</w:t>`], ['noise.bin', noise]])]) {
      expect(await longestStall(async () => {
        expect(await readDocumentText(file, WORD_MIME_TYPE)).toMatchObject({ text: expect.stringMatching(/^start/), isCut: true });
      })).toBeLessThan(MAX_STALL_MS);
    }
  }, 30_000);

  it('R4: a ZIP that unpacks to far too much, and one of very deep folders', async () => {
    const dense = zipOf([['zeros.bin', Buffer.alloc(200 * MB)]]);
    const deep = zipOf(Array.from({ length: 1_000 }, (_, index): [string, string] => [`${`${index}/`.repeat(200)}f`, '']));
    for (const file of [dense, deep]) {
      expect(await longestStall(() => {
        expect(() => openZipWithinLimits(file, FILE_MANAGER_ZIP_LIMITS)).toThrow(ZipLimitError);
      })).toBeLessThan(MAX_STALL_MS);
    }
  });

  it('R6: code of a user that never ends', async () => {
    const run = (code: string) => runInIsolate({
      label: 'Test run', prelude: 'globalThis.__isolateOutput = () => undefined;', code, filename: 'test.js', data: null, timeoutMs: 1500, memoryLimitMb: 32,
    }, {});
    expect(await longestStall(async () => {
      expect(await Promise.all([run('while (true) {}'), run('while (true) {}')])).toMatchObject([{ ok: false }, { ok: false }]);
    })).toBeLessThan(MAX_STALL_MS);
  }, 30_000);

  it('R7: a pattern that takes exponential time in a usual engine', async () => {
    expect(await longestStall(() => {
      expect(validateJsonSchema({ type: 'string', pattern: '^(a+)+$' }, `${'a'.repeat(24)}!`).valid).toBe(false);
    })).toBeLessThan(MAX_STALL_MS);
  });

  it('R7: a list of many objects that must all differ', async () => {
    const items = Array.from({ length: 20_000 }, (_, id) => ({ id }));
    expect(await longestStall(() => {
      expect(validateJsonSchema({ type: 'array', uniqueItems: true }, items)).toEqual({ valid: true });
    })).toBeLessThan(MAX_STALL_MS);
  });

  it('R8: a form of thousands of parts', async () => {
    const part = '--b\r\ncontent-disposition: form-data; name="a"\r\n\r\nx\r\n';
    const body = Buffer.from(`${part.repeat(40_000)}--b--`);
    expect(await longestStall(async () => {
      expect(await post('/api/files', body, { 'content-type': 'multipart/form-data; boundary=b' })).toBe(400);
    })).toBeLessThan(MAX_STALL_MS);
  });
});
