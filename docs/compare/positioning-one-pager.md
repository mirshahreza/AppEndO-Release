# AppEndO positioning (one page)

## Problem

Enterprise teams repeatedly rebuild the same **unglamorous platform layer**: identity, RBAC, admin shell, data access, APIs, workflows, observability, and packaging—before delivering the business feature executives care about. AI coding accelerates output but **increases architectural drift** without shared guardrails.

## Solution

**AppEndO** is a self-hosted **studio + portals** platform: one Node.js stack where builders design data models, APIs, UI, and workflows, operators run the business, and end users use culture-aware portals—without a per-seat SaaS tax.

## Differentiators

1. **Code-first extensibility** — TypeScript Server Functions, Git workspace, standards hub for AI agents (`AGENTS.md`)
2. **Visual delivery** — Component Designer, CRUD Set, Base Components catalog (not one-off generated forms)
3. **Multi-database** — Control plane plus registered edge sources via Data Studio
4. **Package ZIP model** — Extensions, themes, vertical apps (domain suites) installable like products
5. **Governed AI** — In-app Ask/Plan/Agent, 16 MCP packs, inbound MCP for Cursor; RBAC-aware tools

## Who it is for

- IT and product teams shipping **custom LOB apps** and **member/customer portals**
- Integrators standardizing on **one admin shell** across clients
- Organizations requiring **self-host** and **JS/TS** skills on staff

## Not a fit when

- You need a **full ERP** (finance, HR, inventory) out of the box → suite ERP
- **Marketing/blog** is the entire product → a website-first platform
- **Zero dev capacity** and SQL-only citizen dev on Oracle only → APEX-class
- You require **largest public plugin marketplace today** → WordPress/Woo ecosystem
- You want **zero ops** managed backend only → BaaS vendors

## Proof points

- Install wizard, `/api/ready`, workflow designer, package manager, private-vertical in release line
- 174 task-level [HowTos](../how-to/README.md) for operators
- Local CI gate (`npm run ci:local`) for engineering quality

## Roadmap teaser

SAML depth, public marketplace, culture engine enhancements, vertical app parity—track [release:current issues](https://github.com/mirshahreza/AppEndO/issues?q=is%3Aopen+label%3Arelease%3Acurrent).

## Learn more

| Audience | Link |
| --- | --- |
| Intro essay | [../outreach/why-appendo.md](../outreach/why-appendo.md) |
| Product overview | [../product/overview.md](../product/overview.md) |
| Compare matrix | [decision-matrix.md](./decision-matrix.md) |
| License | [../LICENSE-FAQ.md](../LICENSE-FAQ.md) |