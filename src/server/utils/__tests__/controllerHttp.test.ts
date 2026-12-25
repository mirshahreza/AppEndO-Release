import type { Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../config/env';
import { handleWorkflowError } from '../../controllers/workflowTransportSupport';
import { HttpError } from '../../errors/HttpError';
import { errorMiddleware } from '../../middleware/error.middleware';
import { sendHttpError } from '../controllerHttp';

const response = () => {
  const sent = { status: 200, body: null as unknown };
  const res = {
    headersSent: false,
    req: { requestId: 'req-1' },
    status: (status: number) => { sent.status = status; return res; },
    json: (body: unknown) => { sent.body = body; return res; },
  };
  return { res: res as unknown as Response, sent };
};
const leak = new Error("Invalid column name 'secret_ref' in dbo.base_user_totp");
const request = { originalUrl: '/api/x', requestId: 'req-1' } as Request;

describe('unexpected errors (#327 L11)', () => {
  const wasProduction = env.isProduction;
  afterEach(() => { env.isProduction = wasProduction; });

  it('tell a production client only a general text and the request id', () => {
    env.isProduction = true;
    const answers = [
      (res: Response) => sendHttpError(res, leak, 'Failed to load.'),
      (res: Response) => handleWorkflowError(leak, request, res),
      (res: Response) => errorMiddleware(leak, request, res, vi.fn()),
    ].map((send) => {
      const { res, sent } = response();
      send(res);
      return sent;
    });
    for (const { status, body } of answers) {
      expect(status).toBe(500);
      expect(JSON.stringify(body)).not.toContain('secret_ref');
      expect(body).toMatchObject({ success: false, requestId: 'req-1' });
    }
  });

  it('keep their text in development, and expected errors keep it everywhere', () => {
    env.isProduction = false;
    const dev = response();
    sendHttpError(dev.res, leak, 'Failed to load.');
    expect(dev.sent.body).toMatchObject({ error: leak.message });

    env.isProduction = true;
    const expected = response();
    sendHttpError(expected.res, new HttpError(400, 'Name is required.', { code: 'NAME' }), 'Failed to save.');
    expect(expected.sent).toEqual({ status: 400, body: { success: false, error: 'Name is required.', code: 'NAME' } });
  });
});
