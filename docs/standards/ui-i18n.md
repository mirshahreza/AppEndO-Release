# UI text — translation keys only (pages and packages)

> **Shard:** `ui-i18n` · **ID:** `ui.i18n.translation-keys-only`
> **Audience:** AI agents (EndO, Designer agents, coding agents) and developers.
> **Reference implementation:** the private-vertical package pages (`workspace/designer/snapshots/general/draft-vertical-*`).

## Rule (locked)

1. **No hardcoded UI text** in shipped pages or packages. This covers every string a user can see: titles, labels, hints, placeholders, search placeholders, filter and option labels, button text, tooltips, aria labels, page-guide titles and hints, toasts, confirm text, and the loading, empty and error states.
2. **The Designer stores translation keys, not text.** Set the node's `*TranslationKey` prop (or `textContentMode: "translation"` + `translationKey` on `text` / `heading` nodes). The literal next to it is only an English fallback for the editor preview.
3. **Generated page code calls `culture.t("<key>")`.** `import { useCulture } from '@/core/culture/CultureContext'`, then `const culture = useCulture();` as the first line of the component.
4. **Every key ships in all three cultures** (`en`, `fa`, `ar`) in the same PR, the same way the private-vertical package does it (see Mechanism).
5. **Base Info option lists** use the current culture: `/api/base-info/options?root=<id>&lang=${culture.language}`. Never hardcode `lang=en`.

## Mechanism (verified in code, this is how private-vertical works)

| Layer | Where | Notes |
|-------|-------|-------|
| Keys in the Designer document | `*TranslationKey` props: `labelTranslationKey`, `titleTranslationKey`, `placeholderTranslationKey`, `searchPlaceholderTranslationKey`, `loadingMessageTranslationKey`, `emptyContentTranslationKey`, `errorContentTranslationKey`, `refreshLabelTranslationKey`, `hintTranslationKey`, `textTranslationKey`, `optionLabelTranslationKey`, `emptyCellTranslationKey`; text nodes use `textContentMode` + `translationKey` (`src/domain/component-designer/translatableTextContent.ts`) | Codegen (`src/domain/component-designer/codegen.ts`) emits `culture.t(key)` |
| Product translations, per culture | `src/core/system-extensions/culture-packs/overlays/<product>.{us,ir,iq}.json` (us = en, ir = fa, iq = ar), loaded by `src/core/culture/repoProductCultureOverlays.ts` | Key prefixes: `vertical.*`, menus `nav.group.<heading>`, `nav.<pageKey>`, `nav.<pageKey>.description` |
| Merge order | `src/core/culture/cultureTranslationLayers.ts` | base culture pack (`culture-packs/{us,ir,iq}/bundle.ts`) → product overlays → admin overrides |
| Database | platform settings blob `platformCultureTranslations` (`src/server/db/platformCultureTranslationsStore.ts`) | Holds the bundles synced from the repo plus the admin overrides (Settings → Cultures → Translations). Never write translations with ad-hoc SQL. |
| Served per culture | `GET /api/platform/culture-translations/bundle/:bundleId` (public); `PUT /api/platform/culture-translations` (admin) | The client `CultureContext` loads the bundle for the active culture |
| Option-list titles | Base Info records carry per-culture titles in the database | `/api/base-info/options?root=…&lang=<culture>` |

Translations are **not** shipped as per-culture seed rows. They ship as overlay JSON in the repo and reach the database through the culture bundle sync. The only per-culture database rows are Base Info titles.

## Dates follow the culture's calendar

ID `ui.i18n.culture-calendar` (#116, owner decision 2026-12-23). Every date a person reads is in the calendar set for the page's culture (Settings → Cultures): Jalali in `/ir`, in Studio and in portals alike.

- Date, or date and time, in a cell or a line: `<DisplayDate value={…} />`, `<DisplayDate value={…} withTime />`. As a plain string: `useDisplayDate()` (both in `src/core/culture/displayDate.tsx`). Audit cells of a grid keep `MountGridDateText`.
- `Intl` / `toLocaleString` with other options: pass `useCulture().locale`. It already names the calendar when the culture's calendar is not the usual one of its language. Never a fixed `'en-US'`, and never no locale.
- Stay Gregorian: stored values, API fields, exported files, raw technical logs, and the axis of a dashboard chart (its months are Gregorian buckets).
- Guard: `src/core/culture/__tests__/displayDate.test.tsx` (in `test:ci:guards`).

## Checklist for every new or edited page

- [ ] No English literal in the page's `companionTsx` (JSX text, string attributes, tooltips, toasts).
- [ ] Each visible prop in the Designer document has its `*TranslationKey`.
- [ ] Each key exists in `<product>.us.json`, `<product>.ir.json` and `<product>.iq.json`.
- [ ] Menus have `nav.group.*` / `nav.<pageKey>` keys.
- [ ] Base Info lookups pass `lang=${culture.language}`.

## Enforcement

- `tools/appendo-cli/__tests__/packagePagesTranslationKeys.test.ts` fails when a shipped `draft-vertical-*` page has hardcoded UI text, or uses a key that is missing in en, fa or ar. Extend `SHIPPED_PAGE_DIR` when a new package ships pages.
- `npm run hygiene:english-copy` still applies: Arabic and Persian text lives only in the culture packs and overlays, never in page or source code.

## Known gaps (follow-up)

Some Designer props have no `*TranslationKey` counterpart yet, so their document literal stays English even though the generated code uses keys: `aria-label` / `ariaLabel`, `tooltip` in row actions, `items[].textValue` in selects, `baseInfoRecordParentLabel`, `*SuccessToast`. A generic Designer capability for these is platform work; until then, keep the keyed `companionTsx` as the source of truth and re-run the guard after regenerating.

## Cross-links

- English-only source rule: [`ui-core.md`](./ui-core.md) §English-only (production)
- private-vertical locale policy: [`package-private-vertical-locale-policy.md`](./package-private-vertical-locale-policy.md)
- Package pages: [`package-ui.md`](./package-ui.md)

## Base Info titles

Base Info option titles are culture keys `base_info.title.<id>` with en/fa/ar values in the product overlays (`private-vertical.{us,ir,iq}.json`). Repo values sit under the stored bundle (`baseInfoRepoCultureLayer.ts`), so existing databases get them without a migration and admin edits still win. Data APIs that enrich `*Title` fields use `langSource: "query:lang"` and pages pass `lang=${culture.language}`.

Grid `lookup` and `status-badge` cells whose value is a Base Info id render `base_info.title.<id>` from the current culture's bundle (`resolveDesignerGridBaseInfoCultureLabel`); the enriched `*Title` is only the fallback. Every private-vertical Base Info title must exist in all three overlays in that culture's own language; `verticalProductBaseInfoCultureTitles.test.ts` fails otherwise.
