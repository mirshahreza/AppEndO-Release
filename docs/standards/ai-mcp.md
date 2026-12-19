# AI agent MCP platform

> **Shard:** `mcp-servers` · **In-app playbooks:** [`vibe-operator-playbook.md`](./vibe-operator-playbook.md)

## Product name — AppEndO

The built-in in-app AI assistant (internally always **EndO**) is never called Copilot, AI Chat, or a generic “assistant” in shell chrome. Do not put a chat trigger in the main shell header. `ShellAppEndOButton` is the trigger (Designer overlay); its hover tooltip and screen-reader labels show the resolved name.

**Name and icon per portal (#32).** The name the user sees resolves in this order: the portal's `brand.assistant.displayName` (Portals → Identity → Assistant), then the platform `agentDisplayName` (Settings → AI Models), then `EndO` — `resolveEndoDisplayName`. The icon is the portal's `brand.assistant.iconUrl` (uploaded to `portals/<segment>/assistant.<ext>`, allowlisted by `isAllowedPortalAssistantIconUrl`), else the built-in Bot icon. `brand.assistant.enabled: false` hides the trigger and the panel on that portal; the global AI switch still wins. The name is operator-set data, not a translation key. A per-portal welcome text in the panel is out of scope. Occasional subtle attention cues on the closed trigger are allowed (`useAppEndOAttentionCue`) and must respect `prefers-reduced-motion`.

- Built-in packs: in-process under `src/server/services/ai/mcp/builtin/`; catalog `capabilityPacks.ts`.
- MCP tools **Agent mode only**; Plan/Ask must not expose them.
- Scope UI: `AgentCapabilityDropdown.tsx`; persists `agent_capability_scope_json`.
- Default scope: `DEFAULT_AGENT_CAPABILITY_SCOPE` in `capabilityPacks.ts`.
- Write/git-write tools require confirm gate.
- External MCP: SSRF guard (`validateMcpRemoteUrl`); stdio allowlist `ai.mcp.stdioAllowlist[]`; surface errors in trace/UI.
- `appendo-web`: `web_search` · `fetch_url` (readable markdown by default) · `screenshot_url` (Playwright JPEG, SSRF-protected).
- `appendo-http`: only `ai.http.allowedHostnames[]`.
- Inbound host: `GET/POST/DELETE /api/mcp`; API key auth; packs from `ai.mcp.defaultCapabilityPackIds` (draft/git-write excluded).
- Settings: `src/features/settings/components/mcpServers/`.
- Greenfield only — no dual registration paths.
- **Token runtime (p-39):** Agent loop compacts tool observations before they enter LLM history (`toolObservationCompact.ts`); full payloads stay in per-run store for trace/UI. Auto-prune removes duplicate and stale tool messages each iteration (`contextToolObservationMaxTurns`). `listDefinitions({ activePackIds })` limits native tool schema to session-enabled packs. Segment H: heuristic or optional `contextSummarizeWithLlm`; persisted on `base_ai_chat_sessions.context_history_summary`. Token budget uses model-aware `tokenEstimator.ts`.

## API descriptions for chat matching

**Rule:** every API always carries enough description for the assistant to match it to what a user asks in chat, in Persian and English. The API catalog (`find_operations` / `run_operation`, `src/server/services/api-catalog/`) only finds described operations: an undescribed or thinly described API is invisible to the assistant, or matched to the wrong request. ID `ai.api-catalog.descriptions-required`.

**Enough description** (contract: `OperationDescription` in `src/shared/api/contracts/api-catalog/types.ts`):

1. `summary` — one English sentence: what it does.
2. `purpose` — English: when to use it, and when not to if it is easily confused with another operation.
3. Every input field has a description, with units and formats (for example, which calendar a date uses).
4. Title (`titleKey`) and example prompts (`examplesKey`) in en, fa and ar culture bundles; at least two Persian examples.
5. Output fields described for read operations.
6. A risk level: `read`, `write` or `sensitive`.

**Scope, in order:**

- **Platform APIs (now).** Every Express route is described in its `*.routes.descriptions.ts`, or listed in `nonOperationRoutes.ts` with a reason; forbidden surfaces (`forbiddenSurfaces.ts`) are never described. A new route ships with its description in the same change. The guard `scripts/ci/__tests__/apiCatalogCoverage.test.ts` fails on a new undescribed route; the baseline `scripts/ci/api-catalog-undescribed-baseline.txt` only shrinks.
- **Packages (next).** Operations a package ships in its manifest meet the same bar. Planned: package install or publish refuses a manifest operation that does not.
- **APIs made at runtime (next).** Server functions, Data API definitions and form-bound APIs get the same description fields when they are created; the assistant may draft them for the builder to confirm.

**Runtime operations and sources.** APIs made at runtime are now operations in the `runtime` catalog (`runtimeOperations.ts`, always attached like `core`): every published Data API endpoint (`data.<definition key>.<operation id>`; routines and pivots stay out) and every Server Function with an `apiDoc.summary` (`fn.<folder>.<name>`; a GET is `read`, anything else `sensitive`). An undescribed Server Function stays invisible to the assistant; the raw executor is never an operation. Per-user access is the function's own access control. The bucket is rebuilt lazily when the managed-function index changes. Every operation also records where it comes from: `source` (`page` or `form`, portal, pageKey, page URL, form label) is attached from the published pages whose CRUD Set calls the route (`operationSources.ts`, cached 30 s), and `find_operations` returns it. Runtime titles and example prompts (`apiCatalog.ops.<id>.*`) do not resolve yet.

**Guards.** `apiCatalogCoverage.test.ts` checks that every route has a description. `scripts/ci/__tests__/apiCatalogDescriptionBar.test.ts` checks the six-point bar on every operation in the catalog (`scripts/ci/apiCatalogDescriptionBar.ts` prints what falls short):

- The summary is one sentence.
- The summary, the purpose, and the input and output descriptions are English.
- Every operation has at least two Persian examples.
- A change is never marked `read`.

One gap has a baseline: read operations that do not describe their output fields yet are listed in `scripts/ci/api-catalog-read-output-baseline.txt`. That list only shrinks; a new read operation describes its output.

**Search quality.** `scripts/ci/__tests__/apiCatalogSearchQuality.test.ts` asks `find_operations` the same requests in English and Persian, worded the way people ask, across every operation family. It holds hit@1 and hit@5 floors per language; raise them when search gets better, never lower them. Context: [issue #31](https://github.com/mirshahreza/AppEndO-Platform/issues/31).

**Approval form (decision 18).** A `run_operation` call that needs the user shows the operation's input as a form in the chat approval card, pre-filled with the model's arguments: the ask (`EndoApprovalAsk.form`, built by `approvalAsk` in `operationExecutor.ts`) lists each field from the operation's flat input schema (string, integer, number, boolean; enums as a select; array and object fields are not in the form and keep the model's values). Secret fields (`secretFields` or a secret-looking name) never send their value to the client; left empty, the run keeps its own value. The card uses Base Components (`FormField`, `UiInput`, `UiSelect`, `UiSwitch`, `AppButton`, all `size="sm"`). Approve sends `{ approvalId, decision: 'approved', arguments }` to `POST /api/ai/agent/approval`; the server accepts `arguments` only for an API ask with a form, keeps empty secrets, drops unknown keys, validates the result against the operation's input (400, nothing decided, when invalid), saves the edited arguments on the waiting run (`approvedArguments` in its resume state) and with the record's decision (work item output, secrets redacted), and on resume the approved call runs with them; the model's tool result then carries `argumentsEditedByUser: true` and the arguments used. The operation id never changes, and the executor's visibility, validation, quota and idempotency checks run again on the edited arguments. When the model's arguments lack only required fields, the same form asks the user to fill them in (`form.missing`; "More information needed" / Continue), for read operations too. The Inbox decides without a form: its approval runs the model's arguments. Command and tool approvals keep their text `detail`.

**A form exists (decision 18).** When `find_operations` returns an operation whose `source` is a `form`, the assistant calls `offer_form` (`{ operationId, arguments }`) before `run_operation` and waits for the user's choice; with no form it continues in chat. `offer_form` runs nothing (no approval): it checks the operation is visible to the user, as `run_operation` does, and has a form source, else it tells the model to continue in chat. It emits a `form_offer` chat event (`operationId`, `titleKey`, `source`, `endpoint` — the operation route the CRUD Set form calls —, `values` — the arguments for the operation's input fields only, secret fields removed). The card (`EndoFormOfferCard`, `AppButton size="sm"`) offers **Open the form** and **Continue in chat**. Continue in chat sends a chat message, and the model goes on with `run_operation` and its approval form. Open the form stores `{ pageKey, endpoint, values }` as a one-time hand-off (`src/shared/lib/endo/endoFormHandoff.ts`, sessionStorage, ten minutes) and navigates to the page with `?endoForm=<id>` only — values never go in the URL. The published designer page takes the hand-off, removes the parameter (replace), and the first CRUD Set whose create (or patch, with the record id from the endpoint's path parameter) form calls that endpoint opens it pre-filled over its defaults; unknown fields are ignored and nothing is submitted. Nothing matching opens nothing. Form offers, like approval cards, are not restored when a chat is reloaded.

## Internal vibe coding

In-app **AppEndO Agent** (Server Functions · Component Designer · file patches). Playbooks: `vibe-operator-playbook` + `vibe-coding-workflows`. Spec: `specs/vibe-coding/`.

Unified live runtime: generated functions/layouts run on **this same instance** after apply.

## End-user AI assist (EUA)

In-app field help for end users — **separate from** the AppEndO Agent panel (`AiPanel`). Shipped.

| Capability | Settings key (EUA-14) | Implementation |
|------------|----------------------|----------------|
| Textarea context menu + diff/undo | `eua.contextMenu` · `eua.diffUndo` | `src/shared/ui/ai-field-assist/` |
| Field assist on forms (context suggest, structured extract) | `eua.contextSuggest` · `eua.structuredExtract` | `AiAssistFormField` · `AiFieldAssistSectionProvider` · [`ui-core.md`](./ui-core.md) §EUA fields |
| **Image editor AI** (EUA-1) | `eua.imageEditorAi` | [`ImageEditorAiPanel.tsx`](../../src/shared/ui/image-editor/ImageEditorAiPanel.tsx) · [`ImageEditorModal.tsx`](../../src/shared/ui/image-editor/ImageEditorModal.tsx) |
| Semantic field validation (LLM rubric) | `eua.semanticValidation` | `POST /api/eua/field-assist/semantic-validate` · `SemanticAssistTextarea` · `useSemanticFieldValidation` · rubric on `Base Info` metadata (`userGuidance`, `semanticRubric`) or static/`cultureKey`/`vocabOption` policy · Component Designer textarea Advanced: **Semantic rubric** (static or culture key) exports as `SemanticAssistTextarea` |
| In-page vocab guidance edit (admin) | `eua.vocabContextAuthoring` | `PATCH /api/eua/vocab-context/:id` (ADMIN/DEVELOPER) · `ContextVocabSemanticEditDialog` |

Full end-user how-to docs: deferred to [`p-44-platform-documentation.md`](https://github.com/mirshahreza/AppEndO/issues/328) when active.

**IDs:** `ai.assistant.product-name`, `ai.mcp.*`, `ai.vibe.*`, `ai.api-catalog.descriptions-required`.
