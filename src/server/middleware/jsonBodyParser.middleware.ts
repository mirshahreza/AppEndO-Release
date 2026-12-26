import express, { type ErrorRequestHandler, type Request, type RequestHandler } from 'express';
import { countJsonValues } from '../utils/jsonValueCount';
import { hasAdminRole } from './auth.middleware';

/** Base64 pictures of a profile (2 MB) and every normal form fit in this. */
export const DEFAULT_JSON_BODY_LIMIT = '5mb';

type LargeJsonRoute = { methods: readonly string[]; path: RegExp; limit: string; isAdminOnly?: boolean };

/**
 * #327 R1 — the only routes that take more JSON, and only from a signed-in caller: the exposure guard runs
 * first and sets `req.auth`. Add an exact route with its reason, never a prefix; files belong in multipart.
 */
export const LARGE_JSON_ROUTES: readonly LargeJsonRoute[] = [
  // The picture to change, as base64.
  { methods: ['POST'], path: /^\/api\/ai\/image\/edit\/?$/i, limit: '20mb' },
  // The picture editor's result, as base64 (10 MB of picture).
  { methods: ['POST', 'PUT'], path: /^\/api\/file-manager\/image\/content\/?$/i, limit: '15mb' },
  // A whole page or component document of the designer, or its generated code.
  { methods: ['POST', 'PUT'], path: /^\/api\/component-designer\/(drafts(\/[^/]+)?|validate|sync\/code-to-canvas)\/?$/i, limit: '20mb' },
  // Files added to a package, as base64.
  { methods: ['POST'], path: /^\/api\/packages\/[^/]+\/repack\/?$/i, limit: '50mb', isAdminOnly: true },
  // An exported settings file with its pictures and translations.
  { methods: ['POST'], path: /^\/api\/settings\/(transfer\/import|import\/platform)\/?$/i, limit: '20mb', isAdminOnly: true },
];

/**
 * The time a body costs, here and in the code that walks it, grows with its values and not with its bytes:
 * 20 MB of very small ones held the server for seconds. A real page or import of 20 MB stays far below this.
 */
export const MAX_JSON_VALUES = 500_000;

const refuseBody = (type: string, status: number): never => {
  throw Object.assign(new Error(type), { type, status });
};

// No client sends a packed body; a small one could unpack to a very large text.
const parserWithLimit = (limit: string): RequestHandler => express.json({
  limit,
  inflate: false,
  verify: (_req, _res, body, encoding) => {
    // JSON is UTF-8, and the count reads it as such.
    if (encoding && !/^utf-?8$/i.test(encoding)) refuseBody('charset.unsupported', 415);
    if (countJsonValues(body, MAX_JSON_VALUES) > MAX_JSON_VALUES) refuseBody('entity.too.many.values', 413);
  },
});

const defaultParser = parserWithLimit(DEFAULT_JSON_BODY_LIMIT);
const largeParsers = new Map(LARGE_JSON_ROUTES.map((route) => [route, parserWithLimit(route.limit)]));

const parserFor = (req: Request): RequestHandler => {
  if (!req.auth) return defaultParser;
  const pathname = (req.originalUrl || req.url || '').split('?')[0] || '';
  const route = LARGE_JSON_ROUTES.find((item) => item.methods.includes(req.method) && item.path.test(pathname));
  if (!route || (route.isAdminOnly && !hasAdminRole(req))) return defaultParser;
  return largeParsers.get(route) ?? defaultParser;
};

const isMultipartRequest = (req: Request): boolean => (
  (req.headers['content-type'] ?? '').toLowerCase().includes('multipart/form-data')
);

export const createJsonBodyParserMiddleware = (): RequestHandler => (req, res, next) => {
  if (isMultipartRequest(req)) {
    next();
    return;
  }
  parserFor(req)(req, res, next);
};

const BODY_ERRORS: Readonly<Record<string, { status: number; error: string }>> = {
  'entity.too.large': { status: 413, error: 'Uploaded payload is too large.' },
  'entity.too.many.values': { status: 413, error: 'The request body has too many values.' },
  'encoding.unsupported': { status: 415, error: 'Compressed request bodies are not accepted.' },
  'charset.unsupported': { status: 415, error: 'The character set of the request body is not supported.' },
  'entity.parse.failed': { status: 400, error: 'The request body is not valid JSON.' },
};

/** JSON answers for what the body parser refuses. */
export const jsonBodyErrorMiddleware: ErrorRequestHandler = (error, _req, res, next) => {
  const known = BODY_ERRORS[String((error as { type?: unknown } | null)?.type)];
  if (!known || res.headersSent) {
    next(error);
    return;
  }
  res.status(known.status).json({ success: false, error: known.error });
};
