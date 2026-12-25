import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express, { type Response } from 'express';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { sendUserFile, setAssetFileHeaders } from '../sendUserFile';

const answer = async (handler: (res: Response) => void) => {
  const app = express();
  app.get('/', (_req, res) => handler(res));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    return await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  } finally {
    server.close();
  }
};

describe('sendUserFile', () => {
  it('downloads HTML even when it was stored as a picture and asked for inline', async () => {
    const response = await answer((res) => sendUserFile(res, {
      bytes: Buffer.from('<script>alert(1)</script>'),
      name: 'x.png',
      inline: true,
    }));
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(response.headers.get('content-disposition')).toMatch(/^attachment;/);
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('shows a raster picture in the page only when asked', async () => {
    const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#fff' } }).png().toBuffer();
    const inline = await answer((res) => sendUserFile(res, { bytes, name: 'a.png', inline: true }));
    expect(inline.headers.get('content-type')).toBe('image/png');
    expect(inline.headers.get('content-disposition')).toMatch(/^inline;/);
    const download = await answer((res) => sendUserFile(res, { bytes, name: 'a.png' }));
    expect(download.headers.get('content-disposition')).toMatch(/^attachment;/);
  });

  it('keeps a hostile or non-Latin name inside its own parameter', async () => {
    const response = await answer((res) => sendUserFile(res, { bytes: Buffer.from('x'), name: 'گزارش"\r\nX-Bad: 1;\ud800.txt' }));
    expect(response.headers.get('x-bad')).toBeNull();
    const name = /filename\*=UTF-8''(\S+)$/.exec(response.headers.get('content-disposition') ?? '')?.[1];
    expect(decodeURIComponent(name ?? '')).toBe('گزارش"X-Bad: 1;_.txt');
  });
});

describe('setAssetFileHeaders', () => {
  it.each(['.svg', 'text/html; charset=utf-8', 'application/xhtml+xml'])('opens %s in a sandbox', async (type) => {
    const response = await answer((res) => { setAssetFileHeaders(res, type); res.send('x'); });
    expect(response.headers.get('content-security-policy')).toContain('sandbox');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('leaves a font or a script as it is', async () => {
    const response = await answer((res) => { setAssetFileHeaders(res, '.woff2'); res.send('x'); });
    expect(response.headers.get('content-type')).toMatch(/^font\/woff2/);
    expect(response.headers.get('content-security-policy')).toBeNull();
  });
});
