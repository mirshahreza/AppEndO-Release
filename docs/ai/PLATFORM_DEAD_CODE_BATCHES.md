# Platform dead-code batches (Epic #709 Wave 4)

<div dir="rtl" lang="fa">

**خلاصه:** حذف‌های کوچک فقط در scope پلتفرم (بدون `domain/vertical`، `domain/optional-product`، `component-designer`). قبل از حذف: `npm run hygiene:knip` و `npm run hygiene:knip-platform-unused` (نیاز به `npm ci`).

</div>

## Tooling

| Command | Purpose |
|---------|---------|
| `npm run hygiene:knip` | Full-repo Knip (`knip.json`) |
| `npm run hygiene:knip-platform-unused` | JSON list of unused files in platform `src/` scope |
| `npm run hygiene:dead-code-report` | Full survey (gitignored report under `workspace/optimization-pass/`) |

Platform path rules match [`PLATFORM_SOURCE_SCOPE.md`](./PLATFORM_SOURCE_SCOPE.md) and `measure-platform-loc.mjs` vertical prefixes, plus `component-designer` (Wave 3 owns that tree). Parser: `scripts/hygiene/knipPlatformUnused.lib.mjs`.

## Batch 1 (Issue #751)

Removed legacy page shells superseded by the Background Tasks hub (`/studio/jobs`):

| Removed | Reason |
|---------|--------|
| `src/features/jobs/JobsPage.tsx` | `core:Jobs` lazy-loads `BackgroundTasksPage` |
| `src/features/scheduled-tasks/components/ScheduledTasksWorkspace.tsx` | Schedules UI lives on hub + `ScheduledTasksSchedulesRail` |

**Not removed:** `src/shared/api/queries/git.ts` — consumed from `packages/git/workspace` (Knip false positive).

## Wave 3 — Component Designer (Issue #750 · PR #760)

Removed unused designer wizards/helpers and related tests (Knip + manual verify), including:

- `AutoFormWizardDialog.tsx`, `AutoTableWizardDialog.tsx`
- `generatePairwiseCases.ts` (+ test)
- `cultureTranslationSourceGuard.ts`, record-policy helper dead paths, trimmed `useDesignerVersions`

Further designer dedup → new issues; scope `src/domain/component-designer` + `src/features/component-designer`.

## Survey (2026-12-15)

`npm run hygiene:knip-platform-unused` → **0** files (Knip entry `packages/git/workspace/features/git/GitWorkspace.tsx` so `src/shared/api/queries/git.ts` is counted as used).

## Batch 2 (Issue #783 · Epic #709 close)

Re-ran `npm run hygiene:knip-platform-unused` on 2026-12-15 → **0** unused platform files (same as batch 1 survey). No file removals in this batch.

## Next batches

- Re-run `hygiene:knip-platform-unused` after each merge; open a new issue when ≥1 **confirmed** unused files remain; keep batches ≤15 files per optimization shard.
- Bulk vertical domain relocation → product package repositories (not tracked in AppEndO-Platform docs).