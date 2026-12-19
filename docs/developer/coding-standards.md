# Coding standards (developer pointer)

AppEndO coding standards are **shard-based** to avoid stale duplicates. This page routes you to canonical sources; do not copy long rule lists here.

## Precedence (when documents conflict)

1. [`.specify/memory/constitution.md`](../../.specify/memory/constitution.md)
2. Approved `specs/<feature>/`
3. [AGENTS.md](../../AGENTS.md) + **one** [standards/INDEX.md](../standards/INDEX.md) shard
4. [src/ARCHITECTURE.md](../../src/ARCHITECTURE.md)
5. [projectStandards.ts](../../src/config/projectStandards.ts) (machine index)
6. Your task prompt

## Always-on highlights

| Rule | Shard / ID |
| --- | --- |
| Prompt scope only | AGENTS.md |
| Base Components first | `ui-core.md`, catalog `/studio/base-components` |
| Greenfield (no legacy shims) | `greenfield.md` |
| English-only production `src/` | `ui-core.md` |
| FSD import boundaries | constitution §2, `fsdImportBoundaries.test.ts` |
| Sequelize for new `base_*`; Prisma locked | AGENTS.md §6, `data-model.md` |
| HttpOnly cookie JWTs | `dev-auth.md` |
| Record events vs audit tables | `record-event-log.md` |
| Translation keys only in UI | `ui-i18n.md` |
| Products never link to `/studio` | `package-ui.md` |

## Task → shard (examples)

| Task | Open |
| --- | --- |
| CRUD page | `crud-pages.md`, `crud-set.md` |
| Grid/toolbar | `ui-grid.md`, `ui-toolbar.md` |
| Dialog | `ui-dialog.md` |
| Data API | `data-studio.md`, `data-api-pivot.md` |
| Server Function | `server-functions-openapi.md` |
| Package UI | `package-ui.md` |
| AI/MCP | `ai-mcp.md`, `vibe-operator-playbook.md` |

Full map: [standards/INDEX.md](../standards/INDEX.md).

## Agent workflows

- Hub: [AGENTS.md](../../AGENTS.md)
- Page edit lock: `docs/ai/page-edit-locks.json`
- Hygiene: `npm run hygiene:english-copy` for production copy

## Contributing

- One issue, sibling worktree `AppEndO-wt-<N>`, one PR, `npm run ci:local` in that worktree before merge
- Commit messages: `[skip ci]`
- Community: [AppEndO-Release](https://github.com/mirshahreza/AppEndO-Release) per [CONTRIBUTING.md](../../CONTRIBUTING.md)

## Related

- [faq-dev.md](./faq-dev.md)
- [testing.md](./testing.md)