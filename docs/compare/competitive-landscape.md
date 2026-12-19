# Competitive landscape

This document compares AppEndO to common alternatives along dimensions relevant to **enterprise builders**—teams shipping custom internal tools, portals, and vertical apps on their own infrastructure.

AppEndO is **not** positioned as a drop-in replacement for WordPress (marketing sites), Odoo (suite ERP), or Supabase (managed BaaS). See [positioning-one-pager.md](./positioning-one-pager.md).

## Reference products

| Product | Category | Why compare |
| --- | --- | --- |
| **WordPress** (+ WooCommerce) | Website platform / extensible web | Plugin ecosystem, self-host, non-dev admins |
| **Oracle APEX** | Low-code on Oracle DB | Rapid enterprise apps, SQL-centric IT |
| **Odoo** | Modular ERP | Business modules, self-host/SaaS |
| **Retool / Appsmith** | Internal tools builders | Admin UI, DB connectors |
| **Directus / Strapi** | Headless content API + admin | Content/API-first |
| **Supabase** (+ Edge Functions) | BaaS | Postgres, serverless functions, auth |
| **OutSystems / Mendix** | Enterprise low-code | Governance, visual dev, licensing |

Extended comparison table (including ABP Framework) also appears in the root [README.md](../../README.md) § How it compares.

## Comparison dimensions

| Dimension | Question |
| --- | --- |
| Primary use case | Website vs ERP vs internal platform vs dev extensibility |
| Target user | Marketer · analyst · full-stack dev · DBA |
| Extensibility | PHP hooks · PL/SQL · Python modules · TS functions · visual only |
| Data layer | Single DB vs **multi-DB** vs vendor lock-in |
| Hosting | SaaS-only · **self-host** · hybrid |
| Auth / SSO | Built-in · plugins · enterprise SAML (roadmap) |
| Visual builder | Page builder depth · component designer · CRUD parity |
| API-first | Native OpenAPI vs secondary |
| AI integration | Bolt-on vs **in-process agent + MCP** |
| License / TCO | OSS · per-user · per-app · infra |
| Ecosystem | Marketplace size · community |
| Ops complexity | Install wizard · multi-node · git-native workspace |

## Summary matrix (qualitative)

Legend: ✓✓ strength · ✓ good · ◐ partial · ✗ weak · 🟡 planned

```
                    WP    APEX   Odoo   Retool  Supabase AppEndO
Self-host           ✓     ✓      ✓      ◐       ◐        ✓
Multi-DB            ✗     ◐      ✗      ✓       ◐        ✓
Custom code (JS/TS) ◐     ◐      ✓      ◐       ✓        ✓✓
Visual UI builder   ✓     ✓      ✓      ✓       ✗        ✓
Enterprise RBAC     ◐     ✓      ✓      ✓       ◐        ✓
Plugin marketplace  ✓✓    ◐      ✓      ◐       ◐        🟡
Public portals      ✓     ✓      ✓      ◐       DIY      ✓
AI agent in-app     ✗     ✗      ◐      ◐       ◐        ✓
Workflow runtime    ◐     ✓      ✓      ◐       ✗        ✓
```

Re-verify vendor pricing and features before external claims; root README notes last pricing check **2026-06-29**.

## AppEndO differentiators

1. **Unified studio + portals** on one self-hosted stack
2. **TypeScript Server Functions** + Data Studio + OpenAPI as first-class
3. **Component Designer** and **CRUD Set** aligned to enterprise UI standards (Base Components)
4. **ZIP package model** for vertical apps and extensions
5. **In-app agent with MCP packs** and inbound MCP for IDE integration
6. **Multi-database** control plane and edge sources

## Sweet spot

**Internal tools + custom business applications + integrator platform** for JavaScript-capable teams with real heterogeneous data sources.

## Anti-patterns (when not to choose AppEndO)

- Primary need is **content marketing/blog** with largest plugin market → a WordPress-class website platform
- Need **finance/HR ERP modules day one** without custom build → Odoo/SAP-class suite
- Want **fully managed BaaS** with minimal ops → Supabase/Firebase-class
- Team has **no JS/TS capacity** and wants SQL-only rapid apps on Oracle → APEX-class
- Require **mature public app marketplace today** → wait or hybrid; AppEndO marketplace 🟡

## Related

- [decision-matrix.md](./decision-matrix.md)
- [positioning-one-pager.md](./positioning-one-pager.md)
- [../outreach/why-appendo.md](../outreach/why-appendo.md)