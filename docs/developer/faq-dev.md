# Developer FAQ

## Where do I add a new studio route?

1. Create feature under `src/features/<name>/`
2. Register in platform route bindings (`src/config/platform-registry/route-bindings/`)
3. Add manifest / page edit lock entry via `npm run codegen:ai-index`
4. Load relevant standards shard (CRUD, package-ui, etc.)

Use [CODEBASE_INDEX.md](../ai/CODEBASE_INDEX.md) or `get_feature_graph({ pageKey })`.

## Why is there still Prisma?

Legacy control-plane paths. **New** `base_*` tables use **Sequelize**. Do not add Prisma models unless the operator explicitly approves for that task ([AGENTS.md](../../AGENTS.md)).

## Where does business logic belong?

**Domain layer** in `src/server/domain/` orchestrated by services—not in React components or raw route handlers. Server Functions call the same services when possible.

## Can features import each other?

No. Compose in `widgets/` ([architecture-overview.md](./architecture-overview.md)).

## Why did CI not run on GitHub?

Hosted CI is intentionally disabled. Run `npm run ci:local` before merge (selective by diff; `ci:local:plan` / `ci:local:full`) — [AGENTS.md](../../AGENTS.md).

## How do I pick a dev port?

Per-chat slots `1000–1019`; set `PORT` before `npm run dev:ready`. Do not probe random ports.

## Where are OpenAPI and API inventory?

[server-functions-openapi.md](../standards/server-functions-openapi.md), [api-inventory.md](../standards/api-inventory.md).

## How do packages differ from core features?

Core ships the toolchain; optional products (such as private-vertical) are **packages**. System extensions (culture, IdP, MCP packs) use a lighter registry ([system-extensions.md](../architecture/system-extensions.md)).

## Agent edited files I did not want

Check page edit locks; prompts must name `pageKey` explicitly. Revert via Git; review agent confirm gates.

## More help

- [coding-standards.md](./coding-standards.md)
- [../product/faq-user.md](../product/faq-user.md)
- [../governance/glossary.md](../governance/glossary.md)