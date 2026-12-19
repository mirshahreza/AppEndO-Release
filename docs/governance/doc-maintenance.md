# Documentation maintenance

Policy for keeping AppEndO human-facing docs accurate alongside code. Agent canonical rules remain in [AGENTS.md](../../AGENTS.md) and [standards/](../standards/); this governs **product**, **how-to**, **developer**, **compare**, and **governance** packs (p-44 / issue 328).

## When to update

| Event | Update |
| --- | --- |
| **Major feature shipped** | [feature-list.md](../product/feature-list.md) row; relevant product + developer section; HowTo if new UI actions |
| **New studio page / grid action** | Add HowTo from [how-to/_template.md](../how-to/_template.md); tick [how-to/_inventory.md](../how-to/_inventory.md) |
| **Deprecated doc superseded** | Entry in [deprecated-docs-index.md](./deprecated-docs-index.md); banner on old file if kept temporarily |
| **Release tag** | [CHANGELOG.md](../../CHANGELOG.md); optional release notes from [release-notes-template.md](./release-notes-template.md) |
| **README hero / quick start** | Root [README.md](../../README.md) if commands or defaults change |
| **Competitive claim** | [compare/](../compare/) + README table; note verification date |
| **DOC inventory pass** | Regenerate [DOC-0-inventory.md](../DOC-0-inventory.md) via `node scripts/ci/doc-0-inventory.mjs` |

## Ownership

- **Product/how-to/compare** — Product/engineering editors; Persian HowTos for operators
- **Developer** — Engineering contributors; link to shards, do not fork AGENTS
- **Standards** — Shard author updates `docs/standards/*.md` + `projectStandards.ts` in same PR
- **AI index** — `npm run codegen:ai-index` when locks/manifests change

## Freshness labels

Use in feature tables:

- **Shipped** — in production codebase
- **Beta** — behind flag or known gaps documented
- **Planned** — link GitHub issue (`release:*` / epic)

## HowTo completeness

Target: **zero gaps** on `_inventory.md` vs studio UI audit. Each HowTo must follow `_template.md` (FA title, EN slug filename).

## Cross-linking rules

- Product docs explain **what/why**; HowTos are **steps only**
- End each HowTo **مرتبط** section with product overview + sibling HowTos
- Developer docs **point** to standards; avoid duplicating normative text

## Review cadence

- **DOC-7** review pass after large doc waves: [doc-7-review-pass.md](./doc-7-review-pass.md) · tracker [how-to/_review-status.md](../how-to/_review-status.md)
- Folder fixes: `node scripts/ci/p44-sync-howto-folders.mjs` (catalog + overrides)
- Bulk DOC-7 enrich: `node scripts/ci/p44-howto-doc7-enrich.mjs` (draft → reviewed; skips hand-reviewed)
- Before public release claims: run smoke on linked HowTo routes (optional QA skills)

## Related

- [deprecated-docs-index.md](./deprecated-docs-index.md)
- [glossary.md](./glossary.md)
- [../README.md](../README.md) persona map