import http from 'http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/** #327 A1 — reading the project folder (source code, settings) is for ADMIN, also when the access list lets DEVELOPER in. */
vi.mock('../../services/builtinFunctionRegistry.service', () => ({
  builtinFunctionRegistry: {
    ensureLoaded: async () => undefined,
    resolve: () => ({
      record: {
        accessControl: { accessMode: 'specific', allowRoles: ['DEVELOPER', 'ADMIN'], allowUsers: [], denyRoles: [], denyUsers: [] },
      },
    }),
  },
}));
vi.mock('../../middleware/builtInFunctionRuntime.middleware', () => ({
  createBuiltInRuntimePolicyMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

describe('file-manager project scope', () => {
  let server: http.Server;
  let baseUrl = '';
  let role = 'DEVELOPER';

  beforeAll(async () => {
    const app = express();
    app.use((req, _res, next) => {
      req.auth = { userId: 1, email: 'u@example.test', role, roles: [role] };
      next();
    });
    const { mountFileManagerRoutes } = await import('../file-manager.routes');
    mountFileManagerRoutes(app);
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => { server.once('listening', resolve); });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/file-manager`;
  });
  afterAll(async () => { await new Promise((resolve) => { server.close(resolve); }); });

  const READS = ['entries?', 'search?query=a&', 'content?path=package.json&', 'raw?path=package.json&', 'zip/entries?archivePath=a.zip&', 'zip/content?archivePath=a.zip&entryPath=a&'];

  it('refuses a DEVELOPER on every read', async () => {
    role = 'DEVELOPER';
    for (const read of READS) {
      // eslint-disable-next-line no-await-in-loop
      expect((await fetch(`${baseUrl}/${read}scope=project`)).status, read).toBe(403);
    }
  });

  it('lets an ADMIN list it, and a DEVELOPER list the workspace', async () => {
    role = 'ADMIN';
    expect((await fetch(`${baseUrl}/entries?scope=project`)).status).not.toBe(403);
    role = 'DEVELOPER';
    expect((await fetch(`${baseUrl}/entries?scope=workspace`)).status).not.toBe(403);
  });
});
