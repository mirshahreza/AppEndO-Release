import path from 'node:path';
import { ISOLATE_BUSY_ERROR_NAME, runInIsolate, type IsolateHostCapability } from './isolate/isolatePool';
import { ISOLATE_LIBRARY_REQUIRE_SOURCE } from './isolate/isolateLibraryRequire';

/**
 * Server Function surface on the isolate engine (`isolate/isolatePool.ts`): QuickJS in WebAssembly,
 * hosted by the worker pool. Code sees exactly these globals: `req`, `res`, `db`, `workflow`,
 * `connectors`, `ctx`, `console` (log/error), `util` (regexMatch/validateSchema) and `require`
 * (developer libraries under `libsRoot`, loaded as source text; no Node built-ins), plus the
 * standard JavaScript built-ins. Host capabilities are message round trips; data crosses as JSON.
 */

export type SandboxWorkerRequest = {
  compiledCode: string;
  timeoutMs: number;
  sandboxEnvData: {
    req: {
      body: unknown;
      query: unknown;
      params: unknown;
      method: string;
      headers: Record<string, unknown>;
      auth: {
        userId?: number;
        email?: string;
        roles?: string[];
      };
    };
    sessionContext: {
      serverContext: Record<string, unknown>;
      clientContext: Record<string, unknown>;
    } | null;
    dbContext?: { dataSourceId?: string; dataSourceName?: string; database?: string };
    libsRoot?: string;
  };
};

export type SandboxWorkerResult = {
  responseStatusCode: number;
  responseCaptured: boolean;
  responseContentType: 'json' | 'send';
  responseBody: unknown;
};

type SandboxDbQueryFn = (
  operation: string | Record<string, unknown>,
  params?: unknown[],
  context?: { dataSourceId?: string; dataSourceName?: string; database?: string },
) => Promise<{
  data: unknown[];
  count: number;
  source?: { id: string; name: string; type: string };
}>;

/** Resolves with the started instance (when `await: true`) or `undefined` (fire-and-forget). Rejects on resolution/start failure — see `workflowTriggerService.startWorkflowByName`. */
type SandboxStartWorkflowFn = (
  workflowName: string,
  input: unknown,
  options: { await: boolean },
) => Promise<unknown>;

/** PDK-8 bridge — resolves a stored HTTP Connection by name and performs the SSRF-guarded, spec-allowlisted call. Rejects on unknown connection/operation or call failure. */
type SandboxCallHttpConnectorFn = (
  connectionName: string,
  operationId: string,
  params: { pathParams?: Record<string, string>; query?: Record<string, string>; body?: unknown },
) => Promise<unknown>;

const WORKFLOW_START_TIMEOUT_MS = 15000;
const HTTP_CONNECTOR_CALL_TIMEOUT_MS = 20000;
const DB_QUERY_TIMEOUT_MS = 30000;

/** Plain JavaScript run inside the isolate before the function code. */
const SERVER_FUNCTION_PRELUDE = String.raw`
(() => {
  const isolate = globalThis.__isolate;
  delete globalThis.__isolate;
  const data = isolate.data;

  let responseStatusCode = 200;
  let responseCaptured = false;
  let responseContentType = 'json';
  let responseBody;
  const res = {
    json: (body) => {
      responseCaptured = true;
      responseContentType = 'json';
      responseBody = body;
      responseStatusCode = Number(responseStatusCode) || 200;
      return body;
    },
    status: (statusCode) => {
      responseStatusCode = Number(statusCode) || 200;
      return res;
    },
    send: (body) => {
      responseCaptured = true;
      responseContentType = 'send';
      responseBody = body;
      responseStatusCode = Number(responseStatusCode) || 200;
      return body;
    },
    headersSent: () => responseCaptured,
  };

  const db = {
    query: (operation, params = [], context) => isolate.call('db.query', {
      operation,
      params,
      context: Object.assign({}, data.dbContext || {}, context || {}),
    }),
  };

  const workflow = {
    start: (workflowName, input) => isolate.call('workflow.start', { workflowName, input }),
    startAndWait: (workflowName, input) => isolate.call('workflow.startAndWait', { workflowName, input }),
  };

  const connectors = {
    call: (connectionName, operationId, params) => isolate.call('connectors.call', {
      connectionName,
      operationId,
      pathParams: params && params.pathParams,
      query: params && params.query,
      body: params && params.body,
    }),
  };

  const sessionContext = data.sessionContext;
  const sliceAccessor = (slice) => ({ get: (key) => (slice ? slice[key] : undefined) });
  const ctx = {
    get: (key) => {
      if (!sessionContext) return undefined;
      if (Object.prototype.hasOwnProperty.call(sessionContext.serverContext || {}, key)) {
        return sessionContext.serverContext[key];
      }
      return (sessionContext.clientContext || {})[key];
    },
    server: sliceAccessor(sessionContext && sessionContext.serverContext),
    client: sliceAccessor(sessionContext && sessionContext.clientContext),
  };

  const formatArg = (value) => {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return value.stack ? value.name + ': ' + value.message + '\n' + value.stack : String(value);
    if (value === undefined) return 'undefined';
    if (typeof value === 'function') return '[Function]';
    try { return JSON.stringify(value); } catch { return String(value); }
  };
  const format = (args) => args.map(formatArg).join(' ');
  const console = {
    log: (...args) => isolate.log('log', '[Server Function] ' + format(args)),
    error: (...args) => isolate.log('error', '[Edge Error] ' + format(args)),
  };

  const util = {
    regexMatch: (pattern, text, options) => isolate.sync('regexMatch', [pattern, text, options]),
    validateSchema: (schema, value) => isolate.sync('validateSchema', [schema, value]),
  };

  ${ISOLATE_LIBRARY_REQUIRE_SOURCE}

  Object.assign(globalThis, {
    req: data.req,
    res,
    db,
    workflow,
    connectors,
    ctx,
    console,
    util,
    require,
  });
  Object.defineProperty(globalThis, '__isolateOutput', {
    value: () => isolate.encode({ responseStatusCode, responseCaptured, responseContentType, responseBody }),
  });
})();
`;

/** The run awaits `handler()` itself: strip auto-invoke tails and wrap the code in an async IIFE. */
const wrapServerFunctionCode = (compiledCode: string): string => {
  const executableCode = compiledCode
    .replace(/\s*\(async\s*\(\)\s*=>\s*\{\s*await handler\(\);\s*\}\)\(\);?\s*$/g, '')
    .replace(/\s*void handler\(\);?\s*$/g, '')
    .replace(/\s*await handler\(\);?\s*$/g, '');
  return /\bhandler\b/.test(executableCode)
    ? `(async () => {\n${executableCode}\n  await handler();\n})()`
    : `(async () => {\n${executableCode}\n})()`;
};

/** Dev/test convenience: `db.query()` without a wired data source returns a mock row. */
const mockDbQuery: SandboxDbQueryFn = async () => ({ data: [{ mock: 'data', active: true }], count: 1 });

const asRecord = (value: unknown): Record<string, unknown> => (
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
);

const buildCapabilities = (
  dbQuery?: SandboxDbQueryFn,
  startWorkflow?: SandboxStartWorkflowFn,
  callHttpConnector?: SandboxCallHttpConnectorFn,
): Record<string, IsolateHostCapability> => {
  const workflowStart = (awaitResult: boolean): IsolateHostCapability => async (payload) => {
    if (!startWorkflow) {
      throw new Error('No workflow-trigger capability is wired into this sandbox execution — workflow.start()/startAndWait() is unavailable here.');
    }
    const input = asRecord(payload);
    return startWorkflow(String(input.workflowName ?? ''), input.input, { await: awaitResult });
  };
  return {
    'db.query': async (payload) => {
      const input = asRecord(payload);
      const operation = typeof input.operation === 'string' ? input.operation : asRecord(input.operation);
      const params = Array.isArray(input.params) ? input.params : [];
      return (dbQuery ?? mockDbQuery)(operation, params, asRecord(input.context));
    },
    'workflow.start': workflowStart(false),
    'workflow.startAndWait': workflowStart(true),
    'connectors.call': async (payload) => {
      if (!callHttpConnector) {
        throw new Error('No HTTP Connections capability is wired into this sandbox execution — connectors.call() is unavailable here.');
      }
      const input = asRecord(payload);
      return callHttpConnector(String(input.connectionName ?? ''), String(input.operationId ?? ''), {
        pathParams: input.pathParams as Record<string, string> | undefined,
        query: input.query as Record<string, string> | undefined,
        body: input.body,
      });
    },
  };
};

const defaultLibsRoot = (): string => path.join(process.cwd(), 'packages-storage', 'libs');

/**
 * Runs compiled Server Function code in a fresh QuickJS context. Resolves with the captured
 * response; rejects when the run failed (timeout, memory limit, thrown error, never finished
 * without a response).
 */
export const runSandboxInWorkerPool = async (
  workerRequest: SandboxWorkerRequest,
  memoryLimitMb: number,
  dbQuery?: SandboxDbQueryFn,
  startWorkflow?: SandboxStartWorkflowFn,
  callHttpConnector?: SandboxCallHttpConnectorFn,
): Promise<SandboxWorkerResult> => {
  const { libsRoot, ...data } = workerRequest.sandboxEnvData;
  const result = await runInIsolate(
    {
      label: 'Server function',
      prelude: SERVER_FUNCTION_PRELUDE,
      code: wrapServerFunctionCode(workerRequest.compiledCode),
      filename: 'server-function.js',
      data,
      timeoutMs: workerRequest.timeoutMs,
      memoryLimitMb,
      libsRoot: libsRoot ?? defaultLibsRoot(),
      hostCallTimeouts: {
        'workflow.start': { ms: WORKFLOW_START_TIMEOUT_MS, message: 'workflow.start() timed out waiting for a response.' },
        'workflow.startAndWait': { ms: WORKFLOW_START_TIMEOUT_MS, message: 'workflow.startAndWait() timed out waiting for a response.', totalMs: WORKFLOW_START_TIMEOUT_MS * 3 },
        'connectors.call': { ms: HTTP_CONNECTOR_CALL_TIMEOUT_MS, message: 'connectors.call() timed out waiting for a response.', totalMs: HTTP_CONNECTOR_CALL_TIMEOUT_MS * 3 },
        'db.query': { ms: DB_QUERY_TIMEOUT_MS, message: 'db.query() timed out waiting for the database.' },
      },
    },
    buildCapabilities(dbQuery, startWorkflow, callHttpConnector),
  );
  if (!result.ok) {
    if (result.errorName === ISOLATE_BUSY_ERROR_NAME) {
      return { responseStatusCode: 503, responseCaptured: true, responseContentType: 'json', responseBody: { success: false, error: result.error } };
    }
    throw new Error(result.error);
  }
  const output = asRecord(result.output);
  const response: SandboxWorkerResult = {
    responseStatusCode: Number(output.responseStatusCode) || 200,
    responseCaptured: output.responseCaptured === true,
    responseContentType: output.responseContentType === 'send' ? 'send' : 'json',
    responseBody: output.responseBody,
  };
  if (result.stalled && !response.responseCaptured) {
    throw new Error('Server function never finished: it awaited something that can never complete.');
  }
  return response;
};
