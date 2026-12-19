---
name: appendo-build-access-assistant
description: >-
  Build or revise Access Assistant (Studio tools menu, eligibility, page
  manifests, AccessAssistantWizard Subject + Access steps). Use when the user
  mentions Access Assistant, Studio tools access, contextual function Allowed
  toggles on the current page, workspace/access-assistant/pages manifests,
  or دستیار دسترسی. Not Record Policy, not AccessControlModal tri-state,
  not MCP role grants.
---

# Access Assistant

Canonical contract: [`docs/standards/access-assistant.md`](../../../docs/standards/access-assistant.md)  
Wizard shell: [`docs/standards/ui-dialog.md`](../../../docs/standards/ui-dialog.md) §Step wizard

Machine index: `get_project_standards({ query: "access-assistant" })` · id `platform.access-assistant.context`

## Long-running sessions

After the shard is loaded, run phases **non-stop** (manifest → wizard → API → verify). Checkpoint:
`workspace/build-sessions/access-assistant-<pageKey>/progress.json`. See
[`BACKGROUND-BUILD.md`](../BACKGROUND-BUILD.md).

## Start here

1. Read the shard in full (this file is the checklist; shard is law).
2. Load `ui-dialog` §Step wizard if touching `StepWizardShell`.
3. Reuse tokens in `src/features/access-assistant/lib/accessAssistantWizardChrome.ts` — do not invent parallel class strings in steps.

## Non-negotiables (product)

- ADMIN or DEVELOPER only · current `pageKey` only.
- Not on Development / Extensions nav groups.
- **Allowed only** in this UI — off = `none`, not deny.
- Save merges **manifest function ids only**; never wipe unrelated entity ACL.
- Not Record Policy · not org/geo · not MCP pack grants.
- English copy in `src/` · Base Components only.

## Wizard UX (both steps)

| Rule | Requirement |
|------|-------------|
| Shell | `StepWizardShell` `5xl` · title `Configuring access for: {pageTitle}` · body `flex min-h-0 flex-1 flex-col !overflow-hidden` |
| Subject type | Two-up cards on `sm+` · primary ring + check badge when selected |
| Lists | Bordered list host fills **remaining** wizard body height (`flex-1 min-h-0 overflow-y-auto` on scroll host) |
| Toggle pattern | Full-width **`button`** rows · selected = primary subtle wash + trailing `Check` · **no** `UiCheckboxChoice` in a side-by-side flex row with metadata (overlap bug) |
| Access layout | Surface sections in **`md:grid-cols-2`** grid — sparse sections share a row |
| Section vs row type | Section = uppercase compact label · row = `text-sm font-medium` title |
| HTTP method | Semantic badge on method only (GET emerald, POST indigo, PUT amber, PATCH cyan, DELETE rose) |
| Blurb | Show human blurb as title when it differs from slug; avoid duplicate lines |
| Reset | Clear wizard state when dialog closes |

## Step map

1. **Subject** — user **or** role + search picker (`AccessAssistantSubjectStep`).
2. **Access** — surfaces + function allow toggles (`AccessAssistantAccessStep`).

## When changing manifests

- Path: `workspace/access-assistant/pages/{pageKey}.json`
- Include **all** linked surfaces (create/edit modals, grid actions) for core pages before ship.
- Designer pages: prefer derive from draft; document override in workspace if needed.

## When changing API

- Routes: `src/server/routes/access-assistant.routes.ts`
- Service: `src/server/services/access-assistant/accessAssistant.service.ts`
- Contracts: `src/shared/api/contracts/access-assistant/`

## Related (do not merge)

- Entity tri-state / deny columns → `AccessControlModal` · [`ui-dialog.md`](../../../docs/standards/ui-dialog.md) §Access control modal
- Record Policy → [`record-policy.md`](../../../docs/standards/record-policy.md)
- Role MCP → `RoleMcpAccessModal`

## Finish checklist

- [ ] Shard + `projectStandards.ts` updated if rules changed
- [ ] Both wizard steps use `accessAssistantWizardChrome` tokens
- [ ] Access step uses two-column surface grid on `md+`
- [ ] No `UiCheckboxChoice` beside function metadata in Access step
- [ ] English hygiene on touched TSX
