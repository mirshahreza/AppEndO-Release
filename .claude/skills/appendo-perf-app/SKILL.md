---
name: appendo-perf-app
description: >-
  Run ONLY the runtime performance axis (post-boot): API latency, payload, DB/cache,
  client re-render, bundle on hot paths. Use when the user says پرفورمنس, پرفورمنس کن,
  فقط performance, latency, payload, re-render, @appendo-perf-app.
  Do NOT use for boot/startup/READY/first paint (@appendo-perf-startup), dead-code,
  security, or all three axes (@appendo-perf-full) unless those axes are also named.
---

# Runtime performance pass

Follow [`docs/standards/optimization.md`](../../../docs/standards/optimization.md).
**Default axis = `performance` only.** Skip dead-code and security.

If the same message also names dead-code or security, run those named axes too
and still skip unnamed ones.

## Background runner

`OPTIMIZATION_AXES=performance node workspace/optimization-pass/run-optimization-pass.mjs` — see [`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md).

## Start here

1. Read the shard (routing + phase 2 + shared rules).
2. Parse scope (path/feature vs whole repo).
3. Execute phases **0 → 2 → 4** only.
4. Report: fill Performance; Dead code and Security = `N/A — axis not requested`
   (unless the user named them).

## Non-negotiables

- Minimal diff; measure first (payload / query count / renders).
- Do not delete unused files or hunt secrets unless those axes were requested.

## Related

- Boot / server READY / `/api/boot` → [`appendo-perf-startup`](../appendo-perf-startup/SKILL.md)

## Quick commands

```bash
npm run lint
npm run db:apply-performance-indexes
npm run benchmark:api
```
