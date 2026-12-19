# DOC-7 — review pass (HowTo vs UI)

After a large p-44 drop, a **non-author** verifies procedure docs against the running studio.

## Checklist per HowTo

- [ ] `pageKey` / `/studio/...` route matches [studio navigation](../../src/config/platform-registry/navigation/studio.json)
- [ ] Steps name real toolbar labels (English UI as shown; FA title only in H1)
- [ ] Role line matches `auth.allowRoles` on the page
- [ ] `status: reviewed` in frontmatter when done; otherwise `draft`
- [ ] **مرتبط** links to product doc + sibling HowTos

## Wave tracking

See [how-to/_review-status.md](../how-to/_review-status.md).

## Maintainer commands

```bash
node scripts/ci/p44-howto-doc7-enrich.mjs   # bulk enrich drafts (preserves hand-reviewed wave 1)
node scripts/ci/p44-sync-howto-folders.mjs
node scripts/ci/doc-0-inventory.mjs
```

## Completion (2026-12-10)

All **174** catalog HowTos are `status: reviewed` (7 hand + 167 `review: doc7-enriched`). Spot-check high-traffic pages before external publication.

## Scope notes

- Items marked «اگر UI ندارد» in the catalog may stay `draft` with `na_reason` in frontmatter until the UI exists.
- Auth HowTos use `/login` and profile routes, not `/studio/*`.