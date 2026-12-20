---
name: appendo-perf-full
description: >-
  Run the FULL optimization pass (dead code AND performance AND security together).
  Use when the user says اوپتیمایزیشن, اوپتیمایز کن, هر سه محور, @appendo-perf-full,
  or names dead code + performance + security in one request.
  Do NOT use when the user asks for only cleanup, only performance, or only security
  — those have their own skills (appendo-perf-dead-code, appendo-perf-app,
  appendo-perf-security). Boot-only: appendo-perf-startup.
---

# Optimization (all axes)

Follow [`docs/standards/optimization.md`](../../../docs/standards/optimization.md).
**Axes = all three.** Do not skip a named axis.

## Start here

1. Read the shard in full.
2. Parse scope (path/feature vs whole repo). Axes are **all**.
3. Execute phases 0 → 1 → 2 → 3 → 4. Combined priority in the shard applies.

## Non-negotiables

- Minimal diff; no unrelated refactors.
- Confirm dynamic imports / entry points before deleting files (shard §1.3).
- Production usage only — test-only imports still count as dead (shard §1.2b).
- Verify security findings on source before reporting; never commit unless asked (shard §3.4).
- Never log real secrets in the report.
- Finish with the Optimization report template. Fill every axis section.

## Background execution (all axes, resume-safe)

```bash
node workspace/optimization-pass/run-optimization-pass.mjs
# one axis: set OPTIMIZATION_AXES=dead-code
```

Progress: `workspace/optimization-pass/progress.json` · reports: `workspace/optimization-pass/reports/`  
Agent reads FAIL report files and patches; re-run skips PASS steps.  
[`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md)

Sub-skills (`appendo-perf-dead-code`, `appendo-perf-app`, `appendo-perf-security`) use the same runner with `OPTIMIZATION_AXES`.

## Quick commands

```bash
npm run lint
npm run hygiene:knip
npm run hygiene:dependency-footprint
npm run test:critical
npm run db:apply-performance-indexes
npm run benchmark:api
```

## Related

- Hygiene baseline: `docs/standards/optimization.md`
- Security backlog: [issue #330](https://github.com/mirshahreza/AppEndO/issues/330)
- Single axis: `appendo-perf-dead-code` · `appendo-perf-app` · `appendo-perf-security`
