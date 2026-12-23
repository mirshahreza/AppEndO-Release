# AI and MCP (developer guide)

AppEndO embeds an **agent orchestrator**, **in-app chat**, **builtin MCP packs**, optional **remote MCP servers**, and an **inbound MCP HTTP host** for external clients.

Canonical standards: [ai-mcp.md](../standards/ai-mcp.md), operator playbook: [vibe-operator-playbook.md](../standards/vibe-operator-playbook.md).

## Code map

| Area | Path (indicative) |
| --- | --- |
| Orchestrator | `src/core/ai/agent/` |
| Chat services | `src/server/services/ai/` |
| Builtin packs | `src/server/services/ai/mcp/builtin/` |
| MCP HTTP host | inbound route `/api/mcp` (one key per program, tied to its user) |
| Client UI | `src/features/ai-chat`, `endo`, related |

## Modes

- **Ask** — retrieval and explanation; minimal tools
- **Plan** — structured plans
- **Agent** — tool loop with writes gated by confirms and proposal/apply for managed artifacts

## Builtin capability packs

Sixteen packs cover files, codebase, git, web, HTTP, standards, context, data, designer, Server Functions, jobs, packages, memory, cache, OpenAPI, workflow actions. Pack tests live under `mcp/builtin/__tests__/`.

Adding a new builtin pack requires security review (SSRF, path traversal, authz).

## Remote MCP

Settings allow stdio/HTTP MCP servers with **allowlists**. HTTP MCP uses guarded fetch per platform rules. Misconfiguration can exfiltrate data—document operators in [../product/settings-and-security-user.md](../product/settings-and-security-user.md).

## Inbound MCP for Cursor / external IDEs

- An admin turns the host on: Settings → MCP servers → Inbound MCP host, and chooses who may connect programs
- You make a key for your program: chat panel → Left to the assistant → Programs. It is shown once
- Endpoint: `/api/mcp` with `Authorization: Bearer <key>` (or `X-API-Key`)
- The program works as you, with your access and no more; a read key changes nothing. Rules: [ai-mcp.md](../standards/ai-mcp.md#outside-programs-inbound-mcp)
- Complements repository-based Cursor rules ([AGENTS.md](../../AGENTS.md))

## Change pipeline

Managed proposals for Server Functions and designer layouts support **apply** and **rollback** of last apply. Critical tests include agent loop and post-apply verify (`npm run test:critical` subset).

## Extending for features

- Prefer **tools** that call existing domain services, not raw SQL from agents
- Load **one standards shard** into retrieval tools
- Never bypass function access or record policy in tool handlers

## Related

- [../product/ai-assistant-user.md](../product/ai-assistant-user.md)
- [server-functions-dev.md](./server-functions-dev.md)
- Access Assistant: [access-assistant.md](../standards/access-assistant.md)