import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runWithRunAttribution } from '../../../core/ai/agent/runAttribution';
import { ASSISTANT_DISPATCH_HEADER, signAssistantDispatchMark } from '../../domain/client-context/assistantDispatchMark';
import { dispatchInProcess } from '../../services/api-catalog/inProcessDispatch';
import { signAccessToken, signDelegatedAccessToken } from '../../services/auth/token.service';
import { requireAuth } from '../auth.middleware';

/** #243 — the token of a background run opens nothing outside the request made for that run. */

const user = { id: 7, email: 'u@example.test', role: 'CLERK', roles: ['CLERK'] };
const app = express();
app.get('/api/who', requireAuth, (req, res) => { res.json({ userId: req.auth?.userId }); });
const token = signDelegatedAccessToken(user, 'grant-1');
let server: Server;
beforeAll(async () => { server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => { server.once('listening', resolve); }); });
afterAll(async () => { await new Promise((resolve) => { server.close(resolve); }); });
const get = (value: string, mark?: string) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/who`, {
  headers: { authorization: `Bearer ${value}`, ...(mark ? { [ASSISTANT_DISPATCH_HEADER]: mark } : {}) },
});

describe('delegated access token', () => {
  it('is 401 on a normal request, with a forged mark, and with the mark of another run', async () => {
    expect((await get(token)).status).toBe(401);
    expect((await get(token, `${Buffer.from('{"runId":"r","grantId":"grant-1"}').toString('base64url')}.x`)).status).toBe(401);
    expect((await get(token, signAssistantDispatchMark({ runId: 'r' }))).status).toBe(401);
    expect((await get(token, signAssistantDispatchMark({ runId: 'r', grantId: 'grant-2' }))).status).toBe(401);
    expect((await get(signAccessToken(user))).status).toBe(200);
  });

  it('works on the in-process request of its own run', async () => {
    const send = () => dispatchInProcess({ accessToken: token, clientIp: null, userId: '7' }, { method: 'GET', path: '/api/who' }, app);
    expect(await runWithRunAttribution({ runId: 'r', grantId: 'grant-1' }, send)).toMatchObject({ statusCode: 200, body: { userId: 7 } });
    expect(await runWithRunAttribution({ runId: 'r' }, send)).toMatchObject({ statusCode: 401 });
  });
});
