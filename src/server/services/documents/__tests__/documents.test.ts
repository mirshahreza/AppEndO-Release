import fs from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDocumentModel } from '../../../domain/documents/documentSequelizeModels';
import { configureStoredFileSequelizeForTests } from '../../../domain/files/storedFileRepository';
import { getStoredFileModel } from '../../../domain/files/storedFileSequelizeModels';
import { configureFileStoreRootForTests } from '../../files/fileStore.service';
import { configureDocumentsSequelizeForTests } from '../documents.service';

let caller: { userId: number; roles: string[] };
vi.mock('../../../middleware/auth.middleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../middleware/auth.middleware')>()),
  requireAuth: (req: { auth?: unknown }, _res: unknown, next: () => void) => { req.auth = { ...caller, email: 'u@example.test' }; next(); },
}));
const { mountDocumentsRoutes } = await import('../../../routes/documents.routes');

/** #203 — documents over their routes: whatever a user may not read is not there for them. */

const ADMIN = { userId: 1, roles: ['ADMIN'] };
const CLERK = { userId: 7, roles: ['Clerk'] };
const OTHER = { userId: 8, roles: ['SALES'] };

let db: Sequelize;
let server: Server;
let folder: string;

const call = async (method: string, url: string, body?: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/documents${url}`, {
    method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
};
const upload = async (name: string, text: string | Uint8Array<ArrayBuffer>, fields: Record<string, string> = {}): Promise<{ status: number; body: any }> => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  form.append('file', new Blob([text]), name);
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/documents/upload`, { method: 'POST', body: form });
  return { status: response.status, body: await response.json() };
};
const titles = async (): Promise<string[]> => (await call('GET', '')).body.items.map((item: { title: string }) => item.title).sort();
const search = async (query: string): Promise<any[]> => (await call('GET', `/search?query=${encodeURIComponent(query)}`)).body.items;

beforeEach(async () => {
  db = new Sequelize('sqlite::memory:', { logging: false });
  await getDocumentModel(db).sync();
  await getStoredFileModel(db).sync();
  configureDocumentsSequelizeForTests(db);
  configureStoredFileSequelizeForTests(db);
  folder = await fs.mkdtemp(path.join(os.tmpdir(), 'documents-test-'));
  configureFileStoreRootForTests(folder);
  const app = express();
  app.use(express.json());
  mountDocumentsRoutes(app);
  server = await new Promise<Server>((resolve) => { const started = app.listen(0, '127.0.0.1', () => resolve(started)); });
  caller = CLERK;
});
afterEach(async () => {
  await new Promise((resolve) => { server.close(resolve); });
  configureDocumentsSequelizeForTests(null);
  configureStoredFileSequelizeForTests(null);
  configureFileStoreRootForTests(null);
  await db.close();
  await fs.rm(folder, { recursive: true, force: true });
});

describe('documents', () => {
  it('keeps a PDF so that its Persian text is found', async () => {
    const pdf = await fs.readFile(path.join(__dirname, 'fixtures/persian-chrome.pdf'));
    const added = await upload('report.pdf', Uint8Array.from(pdf));
    expect(added).toMatchObject({ status: 201, body: { item: { mimeType: 'application/pdf', isCut: false } } });
    expect((await search('متن فارسی'))[0]).toMatchObject({ id: added.body.item.id, title: 'report' });
    expect((await upload('broken.pdf', 'not a pdf')).status).toBe(422);
  });

  it('shows a document only to who may read it, in every way of reading', async () => {
    const mine = (await upload('یادداشت من.txt', 'secret pineapple')).body.item;
    expect(mine).toMatchObject({ title: 'یادداشت من', fileName: 'یادداشت من.txt', scope: 'personal', canDelete: true });
    caller = ADMIN;
    const open = (await upload('open.txt', 'pineapple for all', { scope: 'organization' })).body.item;
    const sales = (await upload('sales.txt', 'pineapple prices', { scope: 'organization', roles: '["Sales"]' })).body.item;
    expect(sales.roles).toEqual(['Sales']);
    // An admin manages the organization's documents and never sees another user's own.
    expect(await titles()).toEqual(['open', 'sales']);

    const seen = async (id: string): Promise<number[]> => Promise.all(['', '/content'].map(async (tail) => (
      (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/documents/${id}${tail}`)).status
    )));
    expect(await seen(mine.id)).toEqual([404, 404]);

    caller = CLERK;
    expect(await titles()).toEqual(['open', 'یادداشت من']);
    expect((await search('pineapple')).map((hit) => hit.id).sort()).toEqual([mine.id, open.id].sort());
    expect(await seen(sales.id)).toEqual([404, 404]);
    expect((await call('GET', `/${open.id}`)).body.item).not.toHaveProperty('roles');

    caller = OTHER;
    expect((await search('pineapple')).map((hit) => hit.id).sort()).toEqual([open.id, sales.id].sort());
    expect(await seen(mine.id)).toEqual([404, 404]);
    expect(await seen(sales.id)).toEqual([200, 200]);
  });

  it('lets only an admin add and delete documents of the organization, and only the owner their own', async () => {
    expect((await upload('a.txt', 'x', { scope: 'organization' })).status).toBe(403);
    const mine = (await upload('a.txt', 'x')).body.item;
    caller = ADMIN;
    const shared = (await upload('b.txt', 'x', { scope: 'organization' })).body.item;
    expect((await call('DELETE', `/${mine.id}`)).status).toBe(404);
    caller = CLERK;
    expect((await call('DELETE', `/${shared.id}`)).status).toBe(403);
    expect((await call('DELETE', `/${mine.id}`)).status).toBe(200);
    expect(await titles()).toEqual(['b']);
    // The file goes with its document.
    expect(await getStoredFileModel(db).count()).toBe(1);
  });

  it('finds the part that speaks of it, also with other letters and endings', async () => {
    const filler = 'این متن درباره موضوع دیگری است. '.repeat(600);
    const long = (await upload('آیین‌نامه.txt', `${filler}\nمرخصي استعلاجی حداکثر سی روز است.\n${filler}`)).body.item;
    await upload('other.txt', 'nothing here');
    const [hit] = await search('مرخصی‌های استعلاجی');
    expect(hit).toMatchObject({ id: long.id, part: 2 });
    expect(hit.excerpt).toContain('حداکثر سی روز');
    const read = (await call('GET', `/${long.id}?part=2`)).body.item;
    expect(read.text).toContain('حداکثر سی روز');
    expect(read.parts).toBe(4);
    expect((await call('GET', `/${long.id}?part=5`)).status).toBe(400);
    expect(await search('zebra')).toEqual([]);
    // The signs of a search pattern are only text.
    expect(await search('100%_')).toEqual([]);
    expect((await call('GET', '/search?query=%25')).status).toBe(400);
  });

  it('makes a file the user can find, read and download', async () => {
    const made = await call('POST', '', { format: 'docx', title: 'Report: 1/2', content: 'Sales went up.' });
    expect(made.status).toBe(201);
    expect(made.body.item).toMatchObject({ scope: 'personal', fileName: 'Report 1 2.docx' });
    expect((await search('sales'))[0]).toMatchObject({ id: made.body.item.id, url: made.body.item.url });
    const file = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${made.body.item.url}`);
    expect(file.headers.get('content-disposition')).toMatch(/^attachment;/);
    expect(Buffer.from(await file.arrayBuffer()).subarray(0, 2).toString()).toBe('PK');
    expect((await call('POST', '', { format: 'exe', title: 'x', content: 'x' })).status).toBe(400);
  });

  it('says what is wrong with an upload and keeps nothing of it', async () => {
    expect((await upload('a.png', 'x')).status).toBe(415);
    expect((await upload('a.constructor', 'x')).status).toBe(415);
    expect((await upload('a.docx', 'x')).status).toBe(422);
    expect((await upload('a.txt', '   ')).status).toBe(422);
    expect((await upload('a.txt', 'x'.repeat(10 * 1024 * 1024 + 1))).status).toBe(413);
    caller = ADMIN;
    // A mistake in the roles never opens the document to everyone.
    expect((await upload('a.txt', 'x', { scope: 'organization', roles: '[]' })).status).toBe(400);
    expect((await upload('a.txt', 'x', { scope: 'organization', roles: 'Sales' })).status).toBe(400);
    expect(await getStoredFileModel(db).count()).toBe(0);
  });
});
