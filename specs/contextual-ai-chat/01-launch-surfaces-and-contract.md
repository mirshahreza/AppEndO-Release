# Contextual AI Chat Launch (CACL-0-1)

Contract for opening the app-wide AppEndO panel about one record. Decisions: #331 (owner approval
2026-12-09, comment `issuecomment-7539632182`). First surface: Feedback ticket in the Inbox (#443).

## Decisions this contract implements

| ID | Decision |
|----|----------|
| Q1 | The existing app-wide panel (`EndoHost` → `EndoPanel`) opens. No second, inline chat. |
| Q2 | Every launch starts a new chat titled after the record ("Ticket #31"). The current chat is reused only while it is still empty. Earlier chats stay in history. |
| Q3 | A short, editable prompt per record type goes into the composer. It is never sent automatically. |
| Q4 | The record shows as a removable chip, like the other context chips. |
| Q5 | `AiChatContextResourceId` has an `entity` id. |
| Q7 | One global store opens the panel; a surface only hands over a launch descriptor. |
| Q9 | The browser sends only `{ type, id }`. The server loads the record and checks the user's access. |
| Q12 | v1 surfaces: Feedback ticket and Work Item, both in the Inbox. Task waits for the Task package UI. |

## Launch descriptor

`src/shared/api/contracts/ai/chatContextEntity.ts`

```ts
type AiChatLaunchDescriptor = {
  source: string;               // e.g. 'feedback-inbox' (diagnostics only)
  entityType: 'feedback' | 'work-item'; // AI_CHAT_CONTEXT_ENTITY_TYPES
  entityId: number;             // positive integer
  title: string;                // translated by the surface; session title and chip label
  suggestedPrompt: string;      // translated by the surface; composer text, never auto-sent
};
```

`title` and `suggestedPrompt` come from the surface's culture keys (en/fa/ar), so the panel needs
no per-type vocabulary.

## Opening the panel

`src/shared/ui/shell/endoLaunch.ts`

- `launchEndoWithEntity(descriptor)` validates the descriptor, stores it as the one pending
  launch (with a new `nonce`), and opens the panel through the same store as
  `usePersistedEndoOpen`. A bad descriptor returns `false` and opens nothing.
- `EndoPanel` reads `usePendingEndoLaunch()`. When the panel is open, no turn is running and no
  chat is loading, it: starts a new chat unless the current one is empty and unsaved (a pending
  launch also skips restoring the last chat on first open); sets the chat title to `title`; attaches the
  `entity` chip labelled `title`; puts `suggestedPrompt` in the composer; then calls
  `consumeEndoLaunch(nonce)`.
- "New chat" and opening a chat from history drop the record.
- A persisted chat keeps the record title instead of a title generated from the first message.

## Wire format

Chat requests (`/api/ai/agent/run`, `/api/ai/chat`, `/api/ai/chat/stream`) carry
`contextEntity: { type, id }` only while the `entity` chip is attached, and `contextResources`
includes `'entity'`. Any other field in `contextEntity` is dropped by
`normalizeAiChatContextEntityRef`. The `entity` resource is available only when a
`contextEntity` is present (`ChatContextResourceEnv.contextEntity`).

## Server resolution

`src/server/services/ai/chatContextEntity.service.ts` → `resolveChatContextEntityBlock(ref,
contextResources, auth)`:

- No ref, or `entity` not in the resources → nothing is loaded.
- `feedback` → `FeedbackService.getTicketForTextTools(id, auth)`: Inbox roles only (the same rule
  as the #440 text tools), 403 otherwise, 404 for an unknown ticket, 401 without a user. The
  error reaches the client before any model call.
- `work-item` → `loadWorkItemChatSnapshot` (`workItemChatContext.ts`): the same rule as
  `GET /api/workflow-work-items/:id`: 404 when missing, 403 unless `isActorEligibleForWorkItem`
  (candidate / claimant set). The block holds only what the Inbox detail view shows: title,
  summary, type, status, priority, created / due dates, input payload, comments. Assignment
  evidence, output draft, output schema and allowed outcomes are never included.
- The result is a system-prompt block ("Attached record — Feedback ticket #N": status, priority,
  assignee, title, subject, page, route, conversation incl. internal notes) marked as data, not
  instructions. The agent path injects it in every mode (`AgentRunConfig.contextEntityBlock`);
  the plain chat path appends it to the system context.

## Adding a record type

1. Add the type to `AI_CHAT_CONTEXT_ENTITY_TYPES`.
2. Add a loader to `ChatContextEntityLoaders` that applies that record's own read rules, and a
   formatter for its block.
3. Add a surface button that builds a descriptor from its own culture keys and calls
   `launchEndoWithEntity`.

## Feedback surface

`FeedbackAskAppendoButton` in the Inbox staff view (`FeedbackInboxFocusPanel`), next to the text
tools. Shown only to Inbox roles on an install with a chat-capable model
(`useFeedbackTextToolsAvailable`). Culture keys: `feedback.askAppendo.button`,
`feedback.askAppendo.sessionTitle` ("Ticket #{id}"), `feedback.askAppendo.prompt`.

## Deep link (share / bookmark)

`?appendo=v1.{entityType}.{entityId}` on any studio route (e.g. Inbox). Title and prompt are resolved from culture on load; see `endoLaunchDeepLink.ts` and `EndoLaunchDeepLinkEffect`. Launching from a surface also syncs the query param via `history.replaceState`.

## Work Item surface

- `WorkItemAskAppendoButton` in the Work Item detail toolbar (`WorkItemInboxPanel`, Inbox focus view).
- An "Ask AppEndO" entry in the Inbox card row menu for `work_item` rows (`PersonalInboxWorkspace`).
  The desktop grid's fixed action slots are unchanged.
- Gate: `useEndoLaunchAvailable` (`src/shared/ui/shell`) — the AppEndO chat API is admin-only
  (`/api/ai`), so the entry shows only for admins with at least one model that has an API key.
- Culture keys: `shell.inbox.workItem.askAppendo.button`, `.sessionTitle` ("Work item #{id}"),
  `.prompt`.
