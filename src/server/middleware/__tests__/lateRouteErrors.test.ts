import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { applyErrorMiddleware, mountLateRoutes } from '../../app';
import { HttpError } from '../../errors/HttpError';
import { asyncHandler } from '../../utils/asyncHandler';

let server: http.Server | undefined;
afterEach(async () => {
  await new Promise<void>((resolve) => { if (server) server.close(() => resolve()); else resolve(); });
});

describe('errors of routes added after the server listens', () => {
  it('reach the client as JSON, as those of the early routes do', async () => {
    const refuse = asyncHandler(async () => { throw new HttpError(400, 'The address is not valid.'); });
    const app = express();
    app.get('/api/early', refuse);
    applyErrorMiddleware(app);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => { server!.once('listening', resolve); });
    await mountLateRoutes(app, async () => { app.get('/api/late', refuse); });

    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const route of ['/api/early', '/api/late']) {
      const response = await fetch(base + route);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ success: false, error: 'The address is not valid.' });
    }
  });
});
