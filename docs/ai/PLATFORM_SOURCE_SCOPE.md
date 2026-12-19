# Platform source scope (agents)

<div dir="rtl" lang="fa">

**خلاصه:** مخزن **پلتفرم** — استودیو، مدیر پکیج، Data Studio. در فایل‌های track‌شده نام آن دو محصول خصوصی عمودی و اسنپ‌شات‌های طراحی عمودی commit‌شده نباید بماند؛ رفتار محصول فقط از **نصب ZIP** می‌آید. نام پکیج‌هایی که جداگانه از ZIP نصب می‌شوند هم نباید در فایل‌های track‌شده بیاید.

</div>

## What counts as platform

- `src/` — platform features, package manager, Studio, shared infrastructure (no committed private vertical domain trees).
- `src/features/packages/` and `src/core/packages/` — install ZIP, manifest, registry.
- `scripts/` and `tools/` — platform tooling (no committed vertical pack/ETL trees).
- `workspace/` — local/dev fixtures; **do not** commit private vertical designer snapshots or product registry bindings (purge ongoing per `AGENTS.md` always-on rule 19).

See [`docs/development-workflow.md`](../development-workflow.md) for seed exclusions and naming rules.

## Generated (do not read for semantics)

- `src/generated/` — Prisma client and other codegen.

## Product documentation policy

| Scope | Private vertical products | Packages installed from their own ZIPs |
|-------|---------------------------|----------------------------------|
| Tracked tree (`src/`, `workspace/`, `docs/ai/`, agent rules) | **Zero** product names/keywords and no vertical fixtures | **Zero** package names; platform package manager only |
| `README.md`, `docs/product/` | Do not name private vertical products | Do not name them; describe packages in general |

`IS_APPENDO_PLATFORM_REPO` in `src/config/appEndoPlatformRepo.ts` excludes private vertical pages from `page-edit-locks.json` codegen.

## Baseline measurement

```bash
npm run measure:platform-loc
```

Import boundaries: [`docs/architecture/vertical-boundaries.md`](../architecture/vertical-boundaries.md) · `src/shared/lib/verticalImportBoundaries.ts`.