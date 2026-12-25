import fs from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, createPlatformAssetStaticHandler } from '../app';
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
