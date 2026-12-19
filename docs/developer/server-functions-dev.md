# Server Functions (developer guide)

Server Functions are TypeScript modules executed by the AppEndO runtime in response to HTTP requests. They implement custom APIs, integrations, and **Data API** operations generated from Data Studio.

User-facing overview: [../product/server-functions-user.md](../product/server-functions-user.md). Standards: [server-functions-openapi.md](../standards/server-functions-openapi.md).

## Layout

- Registry: `workspace/server-functions/index.json`
- Custom handlers: `workspace/server-functions/custom/<name>.ts`
- Metadata sidecars: `*.metadata.json` for Data API-origin functions

Studio UI lists functions from the registry; enabling/disabling and access flags persist in control-plane storage.

## Authoring custom functions

1. Create function from studio or add files under `workspace/server-functions/custom/`.
2. Follow the platform **template** (exports, route binding, error shape).
3. Use domain services and `EdgeDbRouter` for data access—avoid ad-hoc pools.
4. Register OpenAPI fragment (studio can regenerate).
5. **Test** with studio test panel and automated tests where applicable.

Sandbox limits (if any) are configured in settings; treat them as security boundaries.

### Runtime: QuickJS isolate

Server Function code (engine `SANDBOX_JS`), workflow inline code, edge domain actions, and the package runtimes (package API handlers, install hooks, package workflow actions) run inside **QuickJS compiled to WebAssembly** (`src/core/api/isolate/`), hosted by a pool of worker threads so a busy function never blocks the server. The isolate has no `process`, file system, network, timers, `Buffer`, or Node built-ins. Each run gets a fresh context, so nothing set by one run is visible to the next.

- Globals: `req`, `res`, `db`, `workflow`, `connectors`, `ctx`, `console` (`log`, `error`), `util` (`regexMatch`, `validateSchema`), and `require` for **Libraries** packages (CommonJS source read from the libraries folder only; a package that needs a Node built-in fails with a clear error).
- Host features (`db.query`, `workflow.*`, `connectors.call`) are message round trips; data crosses as JSON (dates stay `Date`).
- Limits: the function's **timeout** is the CPU time spent inside the isolate (waiting for a database or connector reply does not count, an infinite loop after an `await` is still stopped); **memory** is the function's memory setting (64 / 128 / 256 MB) as the isolate heap limit; the stack is 1 MB. A timeout returns `Server function timed out after Nms.`; running out of memory returns `Memory limit exceeded (NMB).`
- No `Intl`: `toLocaleString()` ignores locales inside the isolate.
- Package runtimes use the same engine with their own prelude and host capabilities. The host reads each entry file (API handler and workflow action from the package's extracted runtime folder, install hook from the package's own ZIP) and transpiles it; the entry's default export (or `module.exports`) is called. Package code never gets file access, so one package cannot read another's files.
  - **Package API handler** — `handler(req, res)`: `req` (`body`, `query`, `params` incl. route params, `method`, `headers`, `auth.roles`), `res` (`status`, `json`, `send`, `headersSent()`), `util` (`regexMatch`, `validateSchema`), `require` for **Libraries** (same rules as above), `module` / `exports`. The response is captured and written when the handler finishes; a handler that ends without `res.json` / `res.send` gets a 500. Timeout: the API's `timeoutMs` (default 3000 ms, 1–60 s); memory 128 MB.
  - **Install hook** — `hook(api)`: `api.baseInfo.insertNode(input)`, `api.navigation.addGroupWithItems(input)` (host capabilities scoped to the installing package, as before) and `api.log(...)`. No `require`, no database access of its own (DDL and seed data stay in the package's SQL scripts). Timeout: the hook's `timeoutMs` (default 30 s, 1–60 s); memory 128 MB.
  - **Package workflow action** — `action({ config, input })` returns the output. No host capabilities at all and no `require`. Timeout: the action's `executionTimeoutMs` (1–60 s); memory 128 MB.

## Data API origin

When Data Studio generates routes, handlers reference **edge model** and **operation** IDs. Do not hand-edit generated cores without understanding regen flow; prefer model changes in Data Studio.

## Access and exposure

- **Function access** roles gate invocation.
- **API exposure** settings control public vs internal and rate limits ([api-exposure.md](../standards/api-exposure.md)).
- Aggregated Swagger at `/api/docs` respects the same exposure rules.

## OpenAPI

Keep OpenAPI in sync with route and schema changes. Integrators rely on `/api/docs` and per-function exports.

## Testing

- Studio manual test payload
- Pack tests: `src/server/services/ai/mcp/builtin/__tests__/serverFunctionPack.test.ts`
- Broader CI: `npm run test:ci` locally before merge

## MCP and agent

The Server Functions MCP pack exposes discovery and test tools to the in-app agent. Agent writes may go through proposal/apply—same files as manual edits.

## Related

- [auto-crud-dev.md](./auto-crud-dev.md)
- [ai-and-mcp-dev.md](./ai-and-mcp-dev.md)
- HowTos: [../how-to/server-functions/](../how-to/README.md)