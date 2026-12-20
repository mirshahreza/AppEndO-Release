# CACL-0-2 — EndoPanel integration audit

Companion to [`01-launch-surfaces-and-contract.md`](01-launch-surfaces-and-contract.md). Maps launch surfaces to code (2026-12-10).

## Store and panel

| Piece | Path | Role |
|-------|------|------|
| Launch API | `src/shared/ui/shell/endoLaunch.ts` | `launchEndoWithEntity`, pending launch nonce |
| Open state | `usePersistedEndoOpen` in `endoLaunch.ts` | Panel visibility |
| Panel host | `src/shared/ui/shell/EndoHost.tsx` | Merges route + published page enrichment |
| Panel | `src/components/EndoPanel.tsx` | Consumes pending launch, composer + chips |
| Descriptor type | `src/shared/api/contracts/ai/chatContextEntity.ts` | `AiChatLaunchDescriptor` (= CACL-Q6) |
| Server block | `src/server/services/ai/chatContextEntity.service.ts` | `resolveChatContextEntityBlock` |

## Surfaces (v1)

| Surface | Component | Entity type |
|---------|-----------|-------------|
| Feedback Inbox | `FeedbackAskAppendoButton.tsx` | `feedback` |
| Work Item detail | `WorkItemAskAppendoButton.tsx` | `work-item` |
| Inbox row menu | `PersonalInboxWorkspace.tsx` | `work-item` |

## Page context (non-entity)

| Piece | Path |
|-------|------|
| Enrichment store | `src/shared/lib/aiPageContextStore.ts` — `usePublishAiPageContext`, `useAiPageContextEnrichment` |
| Route merge | `enrichPageContextFromPath` / `mergeAiPageContext` in `pageContext.ts` (`EndoHost`) |
| Resources | `src/shared/api/contracts/ai/chatContextResources.ts` |

Entity launch does not replace page enrichment; both can attach when the panel opens.

## Tests

- `src/shared/ui/shell/__tests__/endoLaunch.test.tsx`
- `src/server/services/ai/__tests__/chatContextEntity.service.test.ts` (if present)

## Deep link (CACL-Q8)

| Piece | Path |
|-------|------|
| Token encode/decode | `src/shared/routing/endoLaunchDeepLink.ts` — `?appendo=v1.{type}.{id}` |
| URL consume | `src/shared/ui/shell/EndoLaunchDeepLinkEffect.tsx` (mounted from `EndoHost`) |
| Sync on launch | `launchEndoWithEntity` → `history.replaceState` via `buildHrefWithEndoLaunch` |

## Governance (shipped)

| ID | Implementation |
|----|----------------|
| Q10 audit | `chatContextEntityLaunchAudit.ts` — `logger.info('CaclLaunch', …)` on first user turn with `entity` |
| Q11 size cap | `chatContextEntityLimits.ts` — `truncateChatContextEntityBlock` in `chatContextEntity.service.ts` |
| Q13 templates | `caclLaunchCulture.ts` + product culture overlays |
| Q14 tool routing | `contextEntity` on `ToolExecutionContext` + `formatChatContextEntityToolHint` in agent system context |

## Competitive / Task backlog

- CACL-0-3 notes: [`03-competitive-notes.md`](03-competitive-notes.md)
- Task surface (after tsk-package UI): [`04-task-package-hook.md`](04-task-package-hook.md)
- CACL-4 grid helper: `src/shared/ui/shell/askAppendoGridRowAction.ts`