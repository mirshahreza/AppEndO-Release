# Background execution — build & plan skills (agent-driven)

**Audience:** `@appendo-build-access-assistant`, `@appendo-build-crud-set`, `@appendo-build-new-package-plan`, `@appendo-build-frontend-design`, `@appendo-build-ui-playful-polish`.

**Goal:** Multi-hour implementation or drafting **without** “ادامه بدم؟” between phases.
Use a **checkpoint ledger** the agent updates every phase; on resume, read the ledger and
continue from the first `pending` row.

Playwright runners are in [`BACKGROUND-EXECUTION.md`](./BACKGROUND-EXECUTION.md). This doc
covers **agent loops** that have no Node queue.

---

## Non-stop rules

1. **One gate only** — skills may require a single upfront decision (e.g. CRUD Set
   suggest-then-cut vs decide-now). After that, run phases **back-to-back**.
2. **Checkpoint after every phase** — write `workspace/build-sessions/<task-slug>/progress.json`:
   `{ "task": "…", "phases": { "<id>": { "status": "PASS|pending|skip|FAIL", "note?" } }, "updatedAt": "ISO" }`.
3. **Do not ask** the operator to continue between phases unless blocked (missing secret,
   destructive prod action, ambiguous scope that changes architecture).
4. **Assumptions inline** — document in the plan file or checkpoint `note`, do not pause for
   confirmation (see `appendo-build-new-package-plan` pipeline).
5. **Verify in batches** — after each major surface, run the smallest relevant check (`npm run lint`,
   targeted vitest, or a QA runner slice). Fix P0 before the next phase.
6. **Commits** — only when the operator asked; checkpoint files are local resume state.

---

## Skill-specific phase queues

| Skill | Default phase order (extend in checkpoint) |
|-------|---------------------------------------------|
| `appendo-build-new-package-plan` | conventions → research → outline → full `p-packages-<slug>.md` → backlog + index update → self-review vs skeleton |
| `appendo-build-crud-set` | first question → spec fill → `CrudSet` placement → API wiring → lint/tests → optional smoke route |
| `appendo-build-access-assistant` | shard read → manifest/pages delta → wizard steps → eligibility → Studio menu → lint → manual/API verify |
| `appendo-build-frontend-design` | brief → token plan → uniqueness review → implement → optional `run-visual-capture.mjs` + critic loop |
| `appendo-build-ui-playful-polish` | anchor surface → playbook (air, depth, Color-it, hero, motion) → browser verify → optional visual-pass critic |

For UI polish on Studio pages, prefer capture runners from [`BACKGROUND-EXECUTION.md`](./BACKGROUND-EXECUTION.md)
instead of Browser MCP for every viewport.

---

## Token budget

| Do | Avoid |
|----|--------|
| Read one standards shard + one feature folder per phase | Re-read entire `docs/standards/` |
| Patch minimal diffs per phase | Giant single diff at end |
| Subagent **research** only for `appendo-build-new-package-plan` domain pass | Subagent per CRUD field |
| Append checkpoint JSON in one write | Long chat summaries every step |

---

## Resume command (agent)

```text
Read workspace/build-sessions/<task-slug>/progress.json
Open the skill SKILL.md → run the next phase with status pending
Update progress.json → PASS or FAIL with note
```

Operator can monitor: checkpoint mtime, `run.log` if the task also spawned a QA runner.
