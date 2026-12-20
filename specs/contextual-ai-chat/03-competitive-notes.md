# CACL-0-3 — Competitive notes (one page)

Short comparison for contextual “ask AI about this record” launch patterns (2026-12-10).

| Product | Surface | Session | Context attach | User control |
|---------|---------|---------|----------------|--------------|
| **Cursor** | Side chat / Add to chat | Often continues thread; selection adds context | Files/selection as chips | Remove chips before send |
| **Notion AI** | Inline or side panel | Page-scoped Q&A | Current page/block | Edit prompt; scope = page |
| **Linear** | Issue-side AI | Issue thread | Issue id + visible fields | User sends; no auto-send |
| **AppEndO CACL** | Global `EndoPanel` | New chat per launch (reuse only if empty) | `entity` chip + server load | Removable chip; editable template prompt |

**Takeaways adopted in v1:** single app-wide panel (not a second composer), new chat per launch, culture-key prompt templates, server-side record load, `?appendo=v1.{type}.{id}` bookmark links.

**Out of scope v1:** multi-user chat, auto-send, per-entity MCP tools.