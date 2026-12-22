import crypto from 'crypto';
import zlib from 'zlib';
import type { Request, Response } from 'express';

/**
 * Sends a large text body that is the same for every caller (a compiled package UI module),
 * compressing it once per content instead of once per request.
 *
 * The shared `compression` middleware compresses each response as it is sent. For a 2 MB module
 * requested on every page load that is seconds of CPU per visitor on a busy server. Here the
 * brotli and gzip forms are built on first use and kept until the body changes; the response
 * carries its own Content-Encoding, so the middleware leaves it alone. A strong ETag lets a
 * browser that still has the body get a 304.
 */
type Encoding = 'br' | 'gzip';

type CacheEntry = {
  body: string;
  etag: string;
  encoded: Partial<Record<Encoding, Promise<Buffer>>>;
};

const MAX_ENTRIES = 64;
const cache = new Map<string, CacheEntry>();

const compress = (body: string, encoding: Encoding): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const done = (error: Error | null, result: Buffer) => (error ? reject(error) : resolve(result));
    if (encoding === 'br') {
      zlib.brotliCompress(body, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: Buffer.byteLength(body),
        },
      }, done);
      return;
    }
    zlib.gzip(body, { level: 6 }, done);
  });

const pickEncoding = (req: Request): Encoding | null => {
  const accepted = String(req.headers['accept-encoding'] || '').toLowerCase();
  if (/\bbr\b/.test(accepted)) return 'br';
  if (/\bgzip\b/.test(accepted)) return 'gzip';
  return null;
};

const readEntry = (cacheKey: string, body: string): CacheEntry => {
  const existing = cache.get(cacheKey);
  if (existing && existing.body === body) {
    return existing;
  }
  const entry: CacheEntry = {
    body,
    etag: `"${crypto.createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`,
    encoded: {},
  };
  if (!existing && cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(cacheKey, entry);
  return entry;
};

export const resetCompressedCachedBodiesForTests = (): void => {
  cache.clear();
};

export async function sendCompressedCachedBody(
  req: Request,
  res: Response,
  input: { cacheKey: string; body: string; contentType: string },
): Promise<void> {
  const entry = readEntry(input.cacheKey, input.body);
  res.setHeader('Content-Type', input.contentType);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('ETag', entry.etag);
  res.setHeader('Vary', 'Accept-Encoding');

  const ifNoneMatch = String(req.headers['if-none-match'] || '');
  if (ifNoneMatch && ifNoneMatch.split(',').some((tag) => tag.trim().replace(/^W\//, '') === entry.etag)) {
    res.status(304).end();
    return;
  }

  const encoding = pickEncoding(req);
  if (!encoding) {
    res.send(entry.body);
    return;
  }

  let pending = entry.encoded[encoding];
  if (!pending) {
    pending = compress(entry.body, encoding);
    entry.encoded[encoding] = pending;
    pending.catch(() => {
      if (entry.encoded[encoding] === pending) delete entry.encoded[encoding];
    });
  }
  const buffer = await pending;
  res.setHeader('Content-Encoding', encoding);
  res.setHeader('Content-Length', String(buffer.length));
  res.end(buffer);
}
