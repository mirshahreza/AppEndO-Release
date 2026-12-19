import type { Express, Request } from 'express';
import { ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import inject from 'light-my-request';
import { getAccessTokenFromRequest } from '../../middleware/auth.middleware';
import { getRecordEventRequestScope } from '../../domain/client-context/requestAls';
import { ASSISTANT_DISPATCH_HEADER, signAssistantDispatchMark } from '../../domain/client-context/assistantDispatchMark';
import { currentRunAttribution } from '../../../core/ai/agent/runAttribution';
import type { DispatchRequest, DispatchResponse } from './operationRegistry';

/**
 * #321 R1 — EndO runs an operation as one request through the real Express app (in process, no
 * network), carrying the signed-in user's own access token. Every guard, validator, record-event
 * hook and log runs as for the user's own click; nothing here grants more than the user has.
 */

let dispatchApp: Express | null = null;

/** Called once in bootstrap after the app is created; routes added later are still reached. */
export const setInProcessDispatchApp = (app: Express | null): void => {
  dispatchApp = app;
};

export class DispatchUnavailableError extends Error {}

/**
 * Copy the mock request's / response's own class methods onto the instance, stopping at `stop`.
 * Express re-points every request's prototype at its own `req` / `res` objects, so without this the
 * mock would lose the methods that feed its body and collect its reply.
 */
const pinMockMethods = (target: object, stop: object): void => {
  for (let proto = Object.getPrototypeOf(target); proto && proto !== stop; proto = Object.getPrototypeOf(proto)) {
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
      if (key === 'constructor' || Object.prototype.hasOwnProperty.call(target, key)) continue;
      Object.defineProperty(target, key, descriptor);
    }
  }
};

/**
 * `light-my-request` rewrites Express's shared `req` / `res` prototypes when it is handed an Express
 * app, which turns every later real request in the process into a mock one (the server then crashes
 * when a real socket closes). Handing it a plain function skips that rewrite.
 */
const dispatchThrough = (app: Express) => (req: object, res: object): void => {
  pinMockMethods(req, Readable.prototype);
  pinMockMethods(res, ServerResponse.prototype);
  (app as unknown as (req: object, res: object) => void)(req, res);
};

export type DispatchIdentity = {
  accessToken: string;
  clientIp: string | null;
  userId: string;
};

/**
 * The originating request (the agent run) is in the request AsyncLocalStorage. Its token is used
 * only when the request belongs to the same user the agent runs for.
 */
export const resolveDispatchIdentity = (actorUserId: string | number | null | undefined): DispatchIdentity | null => {
  const req: Request | undefined = getRecordEventRequestScope()?.req;
  if (!req || actorUserId === null || actorUserId === undefined) return null;
  const requestUserId = req.auth?.userId;
  if (requestUserId === undefined || requestUserId === null || String(requestUserId) !== String(actorUserId)) return null;
  const accessToken = getAccessTokenFromRequest(req);
  if (!accessToken) return null;
  return { accessToken, clientIp: req.ip ?? null, userId: String(requestUserId) };
};

const parseBody = (payload: string, contentType: string | undefined): unknown => {
  if (!payload) return null;
  if (contentType?.includes('application/json')) {
    try {
      return JSON.parse(payload);
    } catch {
      return payload;
    }
  }
  return payload;
};

export const dispatchInProcess = async (
  identity: DispatchIdentity,
  request: DispatchRequest,
  app: Express | null = dispatchApp,
): Promise<DispatchResponse> => {
  if (!app) throw new DispatchUnavailableError('In-process dispatch is not ready.');
  const headers: Record<string, string> = {
    authorization: `Bearer ${identity.accessToken}`,
    accept: 'application/json',
    // #31 — signed "via the assistant" mark with the run and chat session (audit attribution).
    [ASSISTANT_DISPATCH_HEADER]: signAssistantDispatchMark(currentRunAttribution() ?? { runId: 'unattributed' }),
  };
  if (identity.clientIp) headers['x-forwarded-for'] = identity.clientIp;
  const hasBody = request.body !== undefined && request.method !== 'GET' && request.method !== 'DELETE';
  if (hasBody) headers['content-type'] = 'application/json';
  const response = await inject(dispatchThrough(app) as unknown as Parameters<typeof inject>[0], {
    method: request.method,
    url: request.path,
    query: request.query,
    headers,
    remoteAddress: '127.0.0.1',
    ...(hasBody ? { payload: JSON.stringify(request.body) } : {}),
  });
  return {
    statusCode: response.statusCode,
    body: parseBody(response.payload, String(response.headers['content-type'] ?? '')),
  };
};
