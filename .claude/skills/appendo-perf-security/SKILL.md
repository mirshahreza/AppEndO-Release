---
name: appendo-perf-security
description: >-
  Run ONLY the security audit / hardening axis. Use when the user says سکیوریتی,
  امنیت, فقط security, security audit, @appendo-perf-security, or @appendo-perf-security.
  Do NOT run dead-code cleanup or performance unless the user named those axes too.
  Do NOT use for a full اوپتیمایزیشن pass (that is the optimization skill).
---

# Security pass

Follow [`docs/standards/optimization.md`](../../../docs/standards/optimization.md).
**Default axis = `security` only.** Skip dead-code and performance.

If the same message also names dead-code or performance, run those named axes too
and still skip unnamed ones.

## Background runner

`OPTIMIZATION_AXES=security node workspace/optimization-pass/run-optimization-pass.mjs` — see [`BACKGROUND-EXECUTION.md`](../BACKGROUND-EXECUTION.md).

## Start here

1. Read the shard (routing + phase 3 + shared rules).
2. Parse scope (path/feature vs whole repo).
3. Execute phases **0 → 3 → 4** only.
4. Report: fill Security; Dead code and Performance = `N/A — axis not requested`
   (unless the user named them).

## Non-negotiables

- Minimal diff; severity first (secret leak · SQLi · auth bypass · RCE).
- Verify each finding on the source file before reporting (shard §3.4).
- Never log real secrets in the report — path + issue type only.
- Never commit / push / PR unless the user asked.
- Do not delete unused files or tune queries unless those axes were requested.

## Quick commands

```bash
npm run lint
npm run test:critical
```

## Related

- Security backlog: [issue #327](https://github.com/mirshahreza/AppEndO-Platform/issues/327)
