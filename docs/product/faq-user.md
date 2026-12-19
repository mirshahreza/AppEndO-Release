# User FAQ

Short answers for administrators and operators. For procedures, follow links into [how-to/](../how-to/README.md).

## Product positioning

### Is AppEndO a website builder like WordPress?

No. AppEndO is a **studio + portals** platform for custom business applications. Packages can add content sites, but core is not a blogging-first product. See [../compare/positioning-one-pager.md](../compare/positioning-one-pager.md).

### Is AppEndO an ERP like Odoo?

No out-of-the-box ERP. You install **vertical apps** and build on Data Studio, workflows, and Server Functions. Compare [../compare/decision-matrix.md](../compare/decision-matrix.md).

## Technical concepts

### Why Server Functions instead of only Data API?

**Data API** covers modeled CRUD. **Server Functions** add arbitrary TypeScript logic, integrations, and orchestration. Use functions when business rules exceed generated routes. [server-functions-user.md](./server-functions-user.md)

### What is the difference between a plugin, package, and theme?

**Package** is the ZIP artifact. Colloquially **plugin** means an extension package. **Theme** packages change visual tokens/shell styling only. [plugins-user.md](./plugins-user.md)

### Control plane vs data source?

**Control plane** DB holds users, settings, registry. **Data sources** hold application tables. [data-sources.md](./data-sources.md)

### Why do I not see a sidebar item?

Your **role** lacks function access for that page. Ask an administrator; do not share credentials. [users-and-roles.md](./users-and-roles.md)

## AI

### Ask vs Plan vs Agent?

**Ask** = Q&A. **Plan** = steps without execution. **Agent** = tools and possible writes with confirms. [ai-assistant-user.md](./ai-assistant-user.md)

### Can Cursor replace the in-app agent?

They serve different surfaces: Cursor edits source; in-app agent uses **live MCP tools**. Many teams use both. [../outreach/why-appendo.md](../outreach/why-appendo.md)

## Operations

### When must I restart the server?

After some **package** installs (libraries), credential key rotation, or deployment doc steps. Development: `PORT=<port> npm run dev:ready` per worktree rules.

### Where is OpenAPI?

Aggregated: `/api/docs` when enabled. Per function from Server Functions grid. [server-functions-user.md](./server-functions-user.md)

## Licensing (high level)

AppEndO uses a **custom license**: self-host and operate official portals for your organization; **public hosting of a source fork** is not allowed. Details: [../LICENSE-FAQ.md](../LICENSE-FAQ.md).

## Still stuck?

- Glossary: [../governance/glossary.md](../governance/glossary.md)
- Feature list: [feature-list.md](./feature-list.md)
- Open issues: [GitHub AppEndO](https://github.com/mirshahreza/AppEndO/issues)