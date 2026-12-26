import express, { type Express } from 'express';
import { IncomingMessage, ServerResponse, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyBaseMiddleware } from '../app';
import { LogLevel, logger } from '../../core/logging/Logger';
import { dispatchInProcess } from '../services/api-catalog/inProcessDispatch';
import { runWithRunAttribution } from '../../core/ai/agent/runAttribution';

const identity = { accessToken: 't', clientIp: null, userId: '1' };

const buildApp = (): Express => {
  const app = express();
  applyBaseMiddleware(app, {
    resolveHttpMethodLogId: (req) => `HTTP ${req.method} ${req.path}`,
    sanitizeClientPayloadForLog: (payload) => ({ sanitized: payload, stats: null }),
  });
  app.get('/api/users', (_req, res) => {
    res.json({ items: Array.from({ length: 100 }, (_, id) => ({ id })) });
  });
  app.post('/api/echo', (req, res) => {
    res.json({ got: req.body });
  });
  app.post('/api/fails', (_req, res) => {
    res.status(400).json({});
  });
  app.post('/api/slow', (_req, res) => {
    setTimeout(() => res.json({}), 1_050);
  });
  return app;
};

describe('in-process (EndO) requests through the real app', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs once, with the assistant run, and does not throw when finish fires again', async () => {
    vi.spyOn(logger, 'shouldLogMethod').mockReturnValue(true);
    const info = vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    const uncaught = vi.fn();
    process.on('uncaughtException', uncaught);
    try {
      const app = buildApp();
      const response = await runWithRunAttribution({ runId: 'run-7', chatSessionId: 3 }, () => (
        dispatchInProcess(identity, { method: 'GET', path: '/api/users' }, app)
      ));
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(response.statusCode).toBe(200);
      expect(uncaught).not.toHaveBeenCalled();
      const httpLogs = info.mock.calls.filter(([context]) => context === 'HTTP');
      expect(httpLogs).toHaveLength(1);
      expect(httpLogs[0]?.[2]).toMatchObject({ viaAssistant: { runId: 'run-7', chatSessionId: 3 } });
    } finally {
      process.off('uncaughtException', uncaught);
    }
  });

  it('keeps the request details of failed and slow requests only (#326)', async () => {
    let debug = true;
    vi.spyOn(logger, 'shouldLogMethod').mockImplementation((_id, level) => debug || level !== LogLevel.DEBUG);
    const info = vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    const app = buildApp();
    const logOf = async (path: string) => {
      info.mockClear();
      await dispatchInProcess(identity, { method: 'POST', path, body: { a: 1 } }, app);
      const rows = info.mock.calls.filter(([context]) => context === 'HTTP');
      expect(rows).toHaveLength(1);
      return rows[0]![2] as Record<string, unknown>;
    };

    const fast = await logOf('/api/echo');
    expect(fast).toMatchObject({ statusCode: 200, success: true, durationMs: expect.any(Number) });
    expect(fast).not.toHaveProperty('requestPayload');
    expect(await logOf('/api/fails')).toMatchObject({ statusCode: 400, requestPayload: { body: { a: 1 } } });
    expect(await logOf('/api/slow')).toMatchObject({ statusCode: 200, requestPayload: { body: { a: 1 } } });

    debug = false;
    expect(await logOf('/api/fails')).not.toHaveProperty('requestPayload');
  });

  it('leaves Express request and response prototypes alone, so real requests keep working', async () => {
    const app = buildApp();
    const posted = await dispatchInProcess(identity, { method: 'POST', path: '/api/echo', body: { a: 1 } }, app);
    expect(posted).toMatchObject({ statusCode: 200, body: { got: { a: 1 } } });

    expect(Object.getPrototypeOf(Object.getPrototypeOf(app.request))).toBe(IncomingMessage.prototype);
    expect(Object.getPrototypeOf(Object.getPrototypeOf(app.response))).toBe(ServerResponse.prototype);

    const server: Server = await new Promise((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    try {
      const { port } = server.address() as AddressInfo;
      const real = await fetch(`http://127.0.0.1:${port}/api/echo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ b: 2 }),
      });
      expect(real.status).toBe(200);
      expect(await real.json()).toEqual({ got: { b: 2 } });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
