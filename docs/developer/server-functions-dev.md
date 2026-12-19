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