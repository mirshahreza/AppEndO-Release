import fs from 'node:fs';
import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, createPlatformAssetStaticHandler, createSpaDistStaticHandler } from '../app';
import { ALLOWED_EXTENSIONS } from '../services/package/packageWorkspaceAssets.service';

describe('platform asset folders (#327 X3)', () => {
  let server: Server;
  let base = '';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-assets-'));

  beforeAll(async () => {
    const files = ['page.html', 'page.HTML', 'code.js', 'data.json', 'doc.xml', 'noextension', 'a b.png', 'logo.svg', 'font.otf'];
    for (const name of [...files, ...[...ALLOWED_EXTENSIONS].map((extension) => `file${extension}`)]) {
      fs.writeFileSync(path.join(dir, name), '<script>1</script>');
    }
    fs.mkdirSync(path.join(dir, 'folder.png'));
    fs.writeFileSync(path.join(dir, 'folder.png', 'index.html'), '<script>1</script>');
    const app = createApp();
    app.use('/assets/workspace', createPlatformAssetStaticHandler(dir));
    app.use((_req, res) => { res.status(404).send('next'); });
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/assets/workspace`;
  });
  afterAll(async () => {
    await new Promise((resolve) => { server.close(resolve); });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('serves pictures and fonts, in a sandbox', async () => {
    for (const name of ['a%20b.png', 'logo.svg', 'font.otf', ...[...ALLOWED_EXTENSIONS].map((extension) => `file${extension}`)]) {
      const response = await fetch(`${base}/${name}`);
      expect([name, response.status]).toEqual([name, 200]);
      expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; style-src 'unsafe-inline'; sandbox");
      expect(response.headers.get('x-powered-by')).toBeNull();
    }
  });

  it('answers 404 for every other file, however its name is written', async () => {
    for (const name of ['page.html', 'page.HTML', 'page%2Ehtml', 'page.html/', 'code.js', 'data.json', 'doc.xml', 'noextension', 'folder.png', 'folder.png/', '%E0%A4%A', '']) {
      const response = await fetch(`${base}/${name}`);
      expect([name, response.status]).toEqual([name, 404]);
    }
  });
});

describe('build output folder', () => {
  let server: Server;
  let port = 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-dist-'));

  beforeAll(async () => {
    fs.writeFileSync(path.join(dir, 'release-info.json'), '{"commitSha":"abc"}');
    fs.writeFileSync(path.join(dir, 'robots.txt'), 'ok');
    const app = createApp();
    app.use(createSpaDistStaticHandler(dir));
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await new Promise((resolve) => { server.close(resolve); });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  // http.get sends the path as written; fetch would normalize it first.
  const get = (address: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: address }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    }).on('error', reject);
  });

  it('serves its files, but not release-info.json, however its address is written', async () => {
    expect((await get('/robots.txt')).status).toBe(200);
    for (const address of ['/release-info.json', '/release-info.json?x=1', '/Release-Info.JSON', '/release%2Dinfo.json', '//release-info.json', '/a/../release-info.json', '/a%2F..%2Frelease-info.json', '/release-info.json/', '/a%5C..%5Crelease-info.json']) {
      const res = await get(address);
      expect([address, res.status]).toEqual([address, 404]);
      expect(res.body).not.toContain('abc');
    }
  });
});
