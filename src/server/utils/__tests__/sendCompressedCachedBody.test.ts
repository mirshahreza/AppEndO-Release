import zlib from 'zlib';
import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCompressedCachedBodiesForTests, sendCompressedCachedBody } from '../sendCompressedCachedBody';

const makeRes = () => {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 200,
    sent: undefined as unknown,
    setHeader: (name: string, value: string) => { headers[name.toLowerCase()] = value; },
    status(code: number) { res.statusCode = code; return res; },
    send(body: unknown) { res.sent = body; },
    end(body?: unknown) { res.sent = body; },
  };
  return { res, headers };
};

const makeReq = (headers: Record<string, string>) => ({ headers } as unknown as Request);
const body = 'export const value = 1;\n'.repeat(2000);
const input = { cacheKey: 'pkg/client-boot', body, contentType: 'text/javascript; charset=utf-8' };

describe('sendCompressedCachedBody', () => {
  beforeEach(() => {
    resetCompressedCachedBodiesForTests();
    vi.restoreAllMocks();
  });

  it('sends brotli that decodes to the body, and compresses only once for repeat requests', async () => {
    const spy = vi.spyOn(zlib, 'brotliCompress');
    const first = makeRes();
    await sendCompressedCachedBody(makeReq({ 'accept-encoding': 'gzip, deflate, br' }), first.res as unknown as Response, input);
    const second = makeRes();
    await sendCompressedCachedBody(makeReq({ 'accept-encoding': 'br' }), second.res as unknown as Response, input);

    expect(first.headers['content-encoding']).toBe('br');
    expect(zlib.brotliDecompressSync(first.res.sent as Buffer).toString()).toBe(body);
    expect(second.res.sent).toBe(first.res.sent);
    expect(first.headers['content-length']).toBe(String((first.res.sent as Buffer).length));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('falls back to gzip, and to the plain body when the client accepts neither', async () => {
    const gz = makeRes();
    await sendCompressedCachedBody(makeReq({ 'accept-encoding': 'gzip' }), gz.res as unknown as Response, input);
    expect(gz.headers['content-encoding']).toBe('gzip');
    expect(zlib.gunzipSync(gz.res.sent as Buffer).toString()).toBe(body);

    const plain = makeRes();
    await sendCompressedCachedBody(makeReq({}), plain.res as unknown as Response, input);
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.res.sent).toBe(body);
  });

  it('answers 304 when the browser already has this body', async () => {
    const first = makeRes();
    await sendCompressedCachedBody(makeReq({ 'accept-encoding': 'br' }), first.res as unknown as Response, input);
    const again = makeRes();
    await sendCompressedCachedBody(
      makeReq({ 'accept-encoding': 'br', 'if-none-match': first.headers.etag }),
      again.res as unknown as Response,
      input,
    );
    expect(again.res.statusCode).toBe(304);
    expect(again.res.sent).toBeUndefined();
  });

  it('compresses again when the body under the same key changes', async () => {
    const first = makeRes();
    await sendCompressedCachedBody(makeReq({ 'accept-encoding': 'br' }), first.res as unknown as Response, input);
    const changed = makeRes();
    await sendCompressedCachedBody(
      makeReq({ 'accept-encoding': 'br', 'if-none-match': first.headers.etag }),
      changed.res as unknown as Response,
      { ...input, body: `${body}export const other = 2;\n` },
    );
    expect(changed.res.statusCode).toBe(200);
    expect(changed.headers.etag).not.toBe(first.headers.etag);
    expect(zlib.brotliDecompressSync(changed.res.sent as Buffer).toString()).toContain('other = 2');
  });
});
