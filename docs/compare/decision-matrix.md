# Decision matrix

Questions for **CTOs, product managers, and enterprise architects** evaluating AppEndO against alternatives. Pair with [competitive-landscape.md](./competitive-landscape.md).

## Team and skills

| Question | If yes | If no |
| --- | --- | --- |
| Do you have **JavaScript/TypeScript** developers (or plan to)? | AppEndO, Retool-class, Supabase+custom front | Oracle APEX (SQL/PLSQL), some low-code suites |
| Do you need **git-native** workflow and code review for extensions? | AppEndO (Git workspace + repo) | Pure visual-only SaaS builders |
| Will **AI agents** edit your codebase? | AppEndO + Cursor with AGENTS.md guardrails | Ad-hoc codegen without platform standards |

## Product requirements

| Question | If yes | If no |
| --- | --- | --- |
| Is **ERP finance/HR inventory** required on day one? | Odoo / suite ERP | AppEndO + vertical packages or custom |
| Is **public marketing site / blog** the main product? | WordPress-class website platform | AppEndO portals + a content **package** if needed |
| Are **internal admin tools** the main product? | AppEndO, Retool, Appsmith | — |
| Do you need **customer-facing portals** and vertical apps on same stack? | AppEndO (first-class) | Retool (mostly internal) |
| Is **headless content API** enough without designer? | Directus/Strapi | AppEndO if you need unified RBAC + workflows |

## Data and integration

| Question | If yes | If no |
| --- | --- | --- |
| Multiple **SQL engines** or mixed legacy DBs? | AppEndO multi-source | Single-DB suites |
| **Vendor lock-in to Oracle** acceptable? | APEX | AppEndO, Postgres/SQL Server choice |
| Need **managed Postgres + auth** minimal ops? | Supabase | Self-host AppEndO |

## Security and compliance

| Question | If yes | If no |
| --- | --- | --- |
| **Self-host only** (data residency)? | AppEndO, WordPress, Odoo self-host | SaaS Retool/Supabase |
| Fine-grained **RBAC + record policy**? | AppEndO, enterprise low-code | Simple website roles |
| **SAML SSO** mandatory now? | Verify roadmap; OIDC packs today | — |

## Operations and TCO

| Question | If yes | If no |
| --- | --- | --- |
| Accept **running Node + DB** yourself? | AppEndO | Fully managed BaaS |
| Need **per-seat platform fee** avoidance? | AppEndO (custom license, self-host) | Retool/Odoo SaaS per-seat |
| Need **install wizard + health endpoints**? | AppEndO | Hand-rolled stacks |

## AI and automation

| Question | If yes | If no |
| --- | --- | --- |
| Want **in-app agent** with MCP tools on live data? | AppEndO differentiator | Bolt-on copilots only |
| Agents must **not** bypass RBAC? | AppEndO function access + policy | Ungoverned API keys to LLM |

## Scoring worksheet (example)

Rate each requirement 0–2 (none / partial / must-have). Sum by column for finalists.

| Requirement | Weight | AppEndO | Alternative A | Alternative B |
| --- | --- | --- | --- | --- |
| Self-host | | | | |
| Multi-DB | | | | |
| TS extensibility | | | | |
| Public portals | | | | |
| ERP modules | | | | |
| Marketplace | | | | |
| AI in-process | | | | |

## Next steps after AppEndO shortlist

1. Read [../product/overview.md](../product/overview.md) and [feature-list.md](../product/feature-list.md)
2. Run proof-of-concept: install wizard, Data Studio, one Server Function, one portal page
3. Review [LICENSE-FAQ.md](../LICENSE-FAQ.md) with legal (custom license, fork hosting rules)

## Related

- [positioning-one-pager.md](./positioning-one-pager.md)
- Root [README.md](../../README.md) comparison table