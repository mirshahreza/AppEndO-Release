import express from 'express';
import { describe, expect, it } from 'vitest';
import { dispatchInProcess, resolveDispatchIdentity, DispatchUnavailableError } from '../inProcessDispatch';
import { recordEventRequestAls } from '../../../domain/client-context/requestAls';
import { readAssistantDispatchMark } from '../../../domain/client-context/assistantDispatchMark';
import { runWithRunAttribution } from '../../../../core/ai/agent/runAttribution';

const buildApp = () => {
  const app = express();
  app.set('trust proxy', 'loopback');
  app.use(express.json());
  app.post('/api/echo/:id', (req, res) => {
    res.status(201).json({
      id: req.params.id,
      body: req.body,
      auth: req.header('authorization'),
      ip: req.ip,
      endo: readAssistantDispatchMark(req),
    });
  });
  app.get('/api/echo', (req, res) => { res.json({ query: req.query }); });
  return app;
};

const identity = { accessToken: 'abc', clientIp: '10.1.2.3', userId: '5' };

describe('in-process dispatch', () => {
  it('sends the user token, client IP and JSON body through the app', async () => {
    const response = await dispatchInProcess(identity, { method: 'POST', path: '/api/echo/7', body: { a: 1 } }, buildApp());
    expect(response).toEqual({
      statusCode: 201,
      body: { id: '7', body: { a: 1 }, auth: 'Bearer abc', ip: '10.1.2.3', endo: { runId: 'unattributed' } },
    });
  });

  it('marks the request with the run and chat session of the assistant run (#31 audit attribution)', async () => {
    const response = await runWithRunAttribution({ runId: 'run-1', chatSessionId: 42 }, () => (
      dispatchInProcess(identity, { method: 'POST', path: '/api/echo/7', body: {} }, buildApp())
    ));
    expect((response.body as { endo: unknown }).endo).toEqual({ runId: 'run-1', chatSessionId: 42 });
  });

  it('passes the query string on GET', async () => {
    const response = await dispatchInProcess(identity, { method: 'GET', path: '/api/echo', query: { search: 'x y' } }, buildApp());
    expect(response.body).toEqual({ query: { search: 'x y' } });
  });

  it('fails when no app is set', async () => {
    await expect(dispatchInProcess(identity, { method: 'GET', path: '/api/echo' }, null)).rejects.toBeInstanceOf(DispatchUnavailableError);
  });

  it('uses the originating request token only for the same user', () => {
    const req = { auth: { userId: 5 }, headers: { authorization: 'Bearer tok' }, header: (name: string) => (name === 'authorization' ? 'Bearer tok' : undefined), ip: '1.1.1.1' };
    recordEventRequestAls.run({ req: req as never }, () => {
      expect(resolveDispatchIdentity(5)).toEqual({ accessToken: 'tok', clientIp: '1.1.1.1', userId: '5' });
      expect(resolveDispatchIdentity(6)).toBeNull();
    });
    expect(resolveDispatchIdentity(5)).toBeNull();
  });
});
