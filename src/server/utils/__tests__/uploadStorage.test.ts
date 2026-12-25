import fs from 'node:fs';
import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { uploadArray, uploadSingle } from '../uploadStorage';

describe('uploads (#327 R8)', () => {
  let server: Server;
  let base = '';
  let lastPaths: string[] = [];

  beforeAll(async () => {
    const app = express();
    const options = { maxFileBytes: 1000 };
    app.post('/memory', uploadSingle('file', { ...options, maxFields: 2 }), (req, res) => { res.json({ text: req.file?.buffer.toString(), label: req.body.label }); });
    app.post('/zip', uploadSingle('file', { ...options, refuse: (file) => (file.originalname.endsWith('.zip') ? null : 'Only .zip files are accepted.') }), (_req, res) => { res.json({ ok: true }); });
    app.post('/disk', uploadArray('files', 3, { ...options, maxTotalBytes: 1500, storage: 'disk' }), (req, res) => {
      const files = req.files as Express.Multer.File[];
      lastPaths = files.map((file) => file.path);
      res.json({ texts: files.map((file) => fs.readFileSync(file.path, 'utf8')), hasBuffer: files.some((file) => file.buffer) });
    });
    app.post('/both', uploadSingle('file', { ...options, storage: 'disk-then-memory' }), (req, res) => {
      lastPaths = [req.file!.path];
      res.json({ text: req.file!.buffer.toString() });
    });
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => { await new Promise((resolve) => { server.close(resolve); }); });

  const send = async (path: string, field: string, files: Array<[string, string]>, fields: Record<string, string> = {}) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    for (const [name, text] of files) form.append(field, new Blob([text]), name);
    const response = await fetch(`${base}${path}`, { method: 'POST', body: form });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };

  it('gives a small file in memory with its fields', async () => {
    expect(await send('/memory', 'file', [['a.txt', 'hello']], { label: 'L' })).toEqual({ status: 200, body: { text: 'hello', label: 'L' } });
  });

  it('refuses too large, too many and unwanted parts with JSON', async () => {
    expect(await send('/memory', 'file', [['a.txt', 'x'.repeat(1001)]])).toEqual({ status: 413, body: { success: false, error: 'The file is too large.' } });
    expect(await send('/memory', 'file', [['a.txt', 'x'], ['b.txt', 'x']])).toMatchObject({ status: 400, body: { success: false } });
    expect(await send('/memory', 'file', [['a.txt', 'x']], { a: '1', b: '2', c: '3' })).toMatchObject({ status: 400 });
    expect(await send('/zip', 'file', [['a.txt', 'x']])).toEqual({ status: 400, body: { success: false, error: 'Only .zip files are accepted.' } });
    expect(await send('/disk', 'files', [['a', 'x'.repeat(900)], ['b', 'x'.repeat(900)]])).toEqual({ status: 413, body: { success: false, error: 'The upload is too large.' } });
  });

  it('keeps files on disk only while the request runs', async () => {
    expect(await send('/disk', 'files', [['a', 'one'], ['b', 'two']])).toEqual({ status: 200, body: { texts: ['one', 'two'], hasBuffer: false } });
    expect(lastPaths).toHaveLength(2);
    await vi.waitFor(() => expect(lastPaths.some((file) => fs.existsSync(file))).toBe(false));
    expect(await send('/both', 'file', [['a', 'one']])).toEqual({ status: 200, body: { text: 'one' } });
    await vi.waitFor(() => expect(fs.existsSync(lastPaths[0]!)).toBe(false));
  });

  it('checks the stated length before reading', async () => {
    const statusFor = (headers: http.OutgoingHttpHeaders): Promise<number | undefined> => new Promise((resolve, reject) => {
      const request = http.request(`${base}/memory`, { method: 'POST', headers: { 'content-type': 'multipart/form-data; boundary=b', ...headers } }, (response) => {
        response.resume();
        resolve(response.statusCode);
        request.destroy();
      });
      request.on('error', reject);
      request.write('--b\r\n');
    });
    expect(await statusFor({ 'content-length': 50_000_000 })).toBe(413);
    expect(await statusFor({ 'transfer-encoding': 'chunked' })).toBe(411);
  });
});
