# Server Functions (administrator view)

**Server Functions** are HTTP endpoints implemented in TypeScript and hosted by the AppEndO runtime. Administrators and integrators use them for custom APIs, integrations, and **Data API** routes generated from Data Studio—without deploying a separate API server.

This guide covers **consumption and governance** from the studio UI, not authoring code (see [../developer/server-functions-dev.md](../developer/server-functions-dev.md)).

## What you see in studio

The **Server Functions** page lists registered functions with:

- Route path and HTTP method
- Origin (custom script, Data API, package, wizard)
- Enable/disable and access settings
- Links to **test** payload UI and **OpenAPI** fragment

Grid procedures: [how-to/server-functions/](../how-to/README.md).

## Aggregated API documentation

When exposure settings allow, browsers and tools can open:

- **Per-function OpenAPI** — From the function row or detail
- **Aggregated docs** — Typically `/api/docs` (Swagger UI) for permitted functions

HowTo: [view-aggregated-api-docs](../how-to/server-functions/view-aggregated-api-docs.md), [view-edge-function-openapi](../how-to/server-functions/view-edge-function-openapi.md).

Treat published OpenAPI as the contract for integrators. Version changes should follow your change-management process.

## Access control

Two layers apply:

1. **Function access** — Role must allow invoking the function (studio and HTTP).
2. **Record policy** — Row-level rules on underlying entities for Data API operations.

Denied calls return `403`. If integrators report forbidden errors, adjust roles or policy—not by disabling auth globally.

## Testing from the UI

Use **Test** on a function to send a sample request with the logged-in user's context. Verify:

- Status code and response body
- Correct data source / model for Data API routes
- Audit or record events if configured

## Settings that affect functions

Platform **Settings → Server Functions** (section names may vary) can control defaults, exposure, sandbox limits, and related logging. See [configure-server-functions-settings](../how-to/settings/configure-server-functions-settings.md).

## Relationship to Data Studio

Data Studio can generate **create/read/update/delete** routes bound to edge models. Those appear as Server Functions with `data-api` origin metadata. Administrators manage them like custom functions (access, test, docs).

## When to choose a Server Function

| Use Server Functions when | Consider alternatives when |
| --- | --- |
| You need custom logic beyond CRUD | A CRUD Set page in a portal is enough |
| External systems call your APIs | Public rate limits and exposure review required |
| You integrate with queues, files, AI | Workflow engine may orchestrate humans better |

## FAQ pointers

- [faq-user.md](./faq-user.md) — “Why Server Function?”
- Developers: sandbox, templates, OpenAPI generation in [server-functions-dev.md](../developer/server-functions-dev.md)