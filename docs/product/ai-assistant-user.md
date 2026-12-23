# AI assistant (user guide)

AppEndO ships an **in-app agent** (EndO / AppEndO Agent) beside the studio shell. It helps operators and builders with **Ask** (read-only Q&A), **Plan** (structured plans), and **Agent** (tool use including writes through governed paths).

**Name, icon and visibility per portal.** Each portal can give the agent its own name and icon, or hide it, under Portals → edit → **Assistant**. Empty fields use the platform name from Settings → AI Models (then **EndO**) and the built-in icon. Turning AI off in Settings hides the agent on every portal.

External IDEs (e.g. Cursor) are complementary: they edit the repository; the in-app agent works against the **running platform** and enabled MCP tools.

## Modes

| Mode | Typical use | Write risk |
| --- | --- | --- |
| **Ask** | Explain settings, standards snippets, navigation help | Low |
| **Plan** | Multi-step implementation plan before execution | Low |
| **Agent** | Invoke MCP tools, drafts, managed apply for functions/layouts | Medium — confirm gates apply |

Switch modes from the AI panel header ([switch-ai-mode-plan-ask-agent](../how-to/ai-assistant/switch-ai-mode-plan-ask-agent.md)).

## Capability packs and MCP

**Built-in MCP packs** (16) cover files, codebase, git, web search (when configured), HTTP (allowlisted), standards, data, designer, Server Functions, jobs, packages, memory, cache, OpenAPI, workflow actions, and more.

Administrators enable packs and optional **remote MCP servers** under Settings ([select-agent-capabilities](../how-to/ai-assistant/select-agent-capabilities.md), MCP HowTos in [how-to/settings/](../how-to/README.md)).

### Confirm gate

Destructive or sensitive tools (e.g. git write) may require explicit **confirmation** in the UI ([confirm-agent-destructive-action](../how-to/ai-assistant/confirm-agent-destructive-action.md)). Do not bypass; treat confirms as audit-friendly policy.

## Sessions and history

- Start a **new chat** per task to reduce context drift ([start-new-ai-chat](../how-to/ai-assistant/start-new-ai-chat.md)).
- **Resume** prior sessions from chat history ([resume-ai-session](../how-to/ai-assistant/resume-ai-session.md)).
- Inspect **tool traces** when debugging unexpected changes ([view-ai-trace-or-tool-calls](../how-to/ai-assistant/view-ai-trace-or-tool-calls.md)).

## Inbound MCP (integrators)

A separate **inbound MCP host** (`/api/mcp`) lets outside programs use platform tools. An admin turns it on in Settings and chooses who may connect programs. Each person then makes a key for their own program in the chat panel (Left to the assistant → Programs); the program works as that person, with no more access than theirs. Details: [../standards/ai-mcp.md](../standards/ai-mcp.md), [../developer/ai-and-mcp-dev.md](../developer/ai-and-mcp-dev.md).

## Models and providers

Settings define **AI providers** and **models** (endpoints, keys in vault). Without a configured model, chat may be unavailable. Administrators should set rate and cost policies out of band.

## Safe usage practices

- Use **Ask** for production triage; use **Agent** in non-production or with change windows.
- Review proposals before apply; use Git workspace to commit intentional platform changes.
- Do not paste secrets into chat; rotate keys if leaked.

## Related

- [settings-and-security-user.md](./settings-and-security-user.md)
- HowTos: [how-to/ai-assistant/](../how-to/README.md)