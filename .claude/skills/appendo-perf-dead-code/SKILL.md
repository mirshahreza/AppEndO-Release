---
name: appendo-perf-dead-code
description: >-
  Run ONLY the dead-code / hygiene cleanup axis. Use when the user says کلین آپ,
  کلین‌آپ, پاکسازی کد, کد مرده, فقط dead code, unused files, knip, hygiene,
  @appendo-perf-dead-code, or @appendo-perf-dead-code.
  Do NOT run performance or security unless the user named those axes too.
  Do NOT use for a full اوپتیمایزیشن pass (that is the optimization skill).
---

# Dead-code cleanup

Follow [`docs/standards/optimization.md`](../../../docs/standards/optimization.md).
**Default axis = `dead-code` only.** Skip performance and security.

If the same message also names performance or security, run those named axes too
and still skip unnamed ones.

## Two modes

| Mode | When | Output |
|------|------|--------|
| **Survey** (report only) | «کل ریپو رو بررسی کن», «ببین کجا کد اضافه دارم», no fix asked | `npm run hygiene:dead-code-report` → summarize `workspace/optimization-pass/reports/dead-code-report.md`. Delete nothing. No batch cap. |
| **Fix** (batch) | The user asks to remove / clean | Take candidates from the latest report, verify each (shard §1.3), remove ≤15 files per batch, then phase 4. |

Ambiguous → survey first, then ask which groups to remove.

## Background runner

`OPTIMIZATION_AXES=dead-code node workspace/optimization-pass/run-optimization-pass.mjs` — runs lint, Knip and the report; resume via `workspace/optimization-pass/progress.json`. See [`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md).

## Start here

1. Read the shard (routing + phase 1 + shared rules).
2. Parse scope (path/feature vs whole repo) and mode (survey vs fix).
3. Execute phases **0 → 1 → 4** only (survey stops after phase 1 discovery).
4. Report: fill Dead code; Performance and Security = `N/A — axis not requested`
   (unless the user named them).

## Non-negotiables

- Minimal diff; no unrelated refactors.
- Confirm dynamic imports / entry points before deleting (shard §1.3). Known string-loaded
  files are Knip entries in `knip.json`; add new ones there instead of deleting.
- Production usage only — test-only imports still count as dead (shard §1.2b). The report's
  “used only by tests” list is where these show up; plain Knip cannot see them.
- **Protected paths are never deleted by this skill** (shard §1.3b): vertical-product ETL and the ETL
  console, legacy MembersV2 readers, `legacy-*` files, rollback scripts, `scripts/archive/`.
  List them; the owner decides in their own change.
- Groups that may be intentional (whole folders, EndO health/eval libs, phase installer
  scripts): ask before removing.
- Do not scan APIs for N+1 or secrets unless those axes were requested.

## Quick commands

```bash
npm run hygiene:dead-code-report   # survey: unused files, test-only files, orphan scripts, export counts
npm run hygiene:dependency-footprint   # node_modules size, largest packages, unused deps, prod audit
npm run hygiene:knip               # raw Knip
npm run lint
```
