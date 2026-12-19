# AppEndO documentation

## Persona paths

| Persona | Start here | Time box |
| --- | --- | --- |
| **Administrator / operator** | [product/overview.md](./product/overview.md) → [getting-started-admin.md](./product/getting-started-admin.md) → [how-to/README.md](./how-to/README.md) | ~30 min |
| **Power user (UI only)** | [how-to/README.md](./how-to/README.md) (174 tasks) · [product/faq-user.md](./product/faq-user.md) | Per task |
| **Developer / contributor** | [developer/getting-started.md](./developer/getting-started.md) → [AGENTS.md](../AGENTS.md) | Day 1 |
| **Architect / buyer** | [compare/positioning-one-pager.md](./compare/positioning-one-pager.md) → [decision-matrix.md](./compare/decision-matrix.md) | ~2 h |
| **Doc maintainer** | [governance/doc-maintenance.md](./governance/doc-maintenance.md) · [DOC-0-inventory.md](./DOC-0-inventory.md) | As needed |

### Documentation packs

| Pack | Path |
| --- | --- |
| **Product** (concepts, guides) | [product/](./product/) |
| **HowTo** (one file = one UI task, FA) | [how-to/](./how-to/) |
| **Developer** | [developer/](./developer/) |
| **Compare** | [compare/](./compare/) |
| **Governance** | [governance/](./governance/) |
| **Markdown inventory (DOC-0)** | [DOC-0-inventory.md](./DOC-0-inventory.md) |

---

Audience note: **AI agents** also use this tree; always-on coding rules remain in [`AGENTS.md`](../AGENTS.md). Bulk archived human-only docs live in [`archive/`](./archive/) (`.cursorignore` — explicit `@` to load).

## Active stack (agents)

```
AGENTS.md  (always-on + precedence)
  → docs/standards/INDEX.md  (topic map)
    → one shard
  → constitution / ARCHITECTURE.md  (when architecture)
  → docs/ai/CODEBASE_INDEX.md  (where code lives)
  → https://github.com/mirshahreza/AppEndO/issues  (what to build next)
```

| Path | Role |
|------|------|
| [`../AGENTS.md`](../AGENTS.md) | Always-on invariants + single precedence |
| [`standards/INDEX.md`](./standards/INDEX.md) | Topic map — load one shard |
| [`standards/*.md`](./standards/) | Constraint shards and in-app playbooks |
| [`ai/CODEBASE_INDEX.md`](./ai/CODEBASE_INDEX.md) | **Generated** navigation — `npm run codegen:ai-index` |
| [`work-tracking.md`](./work-tracking.md) | Open work lives in GitHub issues — labels and filters |
| [`architecture/`](./architecture/) | Domain runtime contracts + audit backlogs |

## Domain contracts (load when touching that area)

| Path | Role |
|------|------|
| [`architecture/experience-routing.md`](architecture/experience-routing.md) | Culture × Application × Route |
| [`architecture/system-extensions.md`](architecture/system-extensions.md) | System Extensions vs Packages |
| [`architecture/artifacts.md`](architecture/artifacts.md) | Studio ZIP artifacts map |
| [`architecture/identity-engine.md`](architecture/identity-engine.md) | Identity Engine · provider extensions |
| [`architecture/multi-node-deployment.md`](architecture/multi-node-deployment.md) | Multi-node ops · proxy · health/readiness |
| [`architecture/ui-fluent2-audit.md`](architecture/ui-fluent2-audit.md) | UI token/HTML audit backlog (not a standard) |

## Product docs (p-44 pack)

| Path | Role |
|------|------|
| [`product/overview.md`](./product/overview.md) | What AppEndO is — studio + portals |
| [`product/feature-list.md`](./product/feature-list.md) | Shipped / beta / planned features |
| [`outreach/why-appendo.md`](./outreach/why-appendo.md) | English introduction and AI guardrails narrative |
| [`appendo-architecture.md`](./appendo-architecture.md) | High-level product architecture (FA) |
| [`appendo-features.md`](./appendo-features.md) | MVP inventory from codebase (FA) |

Package ZIP contract: [`architecture/artifacts.md`](architecture/artifacts.md) · [`standards/data-model.md`](standards/data-model.md).

Path-scoped Cursor rules: `.cursor/rules/feature-*.mdc`, `shared-ui.mdc`.