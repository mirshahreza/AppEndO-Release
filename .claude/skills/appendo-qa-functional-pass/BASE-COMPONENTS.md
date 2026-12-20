# Phase 3 — Base Components (every catalog section)

**URL pattern:** `http://127.0.0.1:3200/us/studio/base-components/{sectionId}`

**Per section loop:**

1. Navigate direct URL.
2. Wait for **living preview** (not empty dump card) — see `allCatalogOptionLiveness.test.tsx`.
3. Screenshot: `base-{sectionId}-preview.png`.
4. If config toolbar exists: change **one public prop** (segmented control / checkbox) → screenshot `base-{sectionId}-prop-change.png` → revert if needed.
5. Zero P0/P1 in error buffer.
6. Mark section PASS in this table.

Refresh list when catalog changes: `TARGET_BASE_COMPONENT_SECTION_IDS` in  
`src/features/base-components/catalog/sections/catalogSections.options.ts`.

| sectionId | Status | Notes |
|-----------|--------|-------|
| `crud-set` | PASS | |
| `edit-view` | PASS | |
| `grid` | PASS | |
| `treegrid` | PASS | |
| `chart` | PASS | |
| `kanban` | PASS | |
| `spreadsheet` | PASS | |
| `map` | PASS | |
| `codes` | PASS | |
| `media-players` | PASS | |
| `toolbar` | PASS | |
| `buttons` | PASS | |
| `text-fields` | PASS | |
| `choice-fields` | PASS | |
| `selection-fields` | PASS | |
| `structured-fields` | PASS | |
| `ai-fields` | PASS | |
| `ai-chat-panel` | PASS | |
| `search` | PASS | |
| `date-time` | PASS | |
| `file-media-input` | PASS | |
| `transfer-list` | PASS | |
| `markdown-editor` | PASS | |
| `html-editor` | PASS | |
| `color-picker` | PASS | |
| `variable-color-picker` | PASS | |
| `gradient-picker` | PASS | |
| `border-shadow-picker` | PASS | |
| `dialog` | PASS | |
| `create-edit` | PASS | |
| `confirm` | PASS | |
| `wizard` | PASS | |
| `floating-panel` | PASS | |
| `popover-tooltip` | PASS | |
| `breadcrumbs` | PASS | |
| `tabs` | PASS | |
| `accordion-disclosure` | PASS | |
| `sidebar-menu` | PASS | |
| `surface-box` | PASS | |
| `scroll-area` | PASS | |
| `dock-pane` | PASS | |
| `canvas-toolbar` | PASS | |
| `toolbox-panel` | PASS | |
| `component-layout` | PASS | |
| `client-component` | PASS | |
| `where-builder` | PASS | |
| `relations` | PASS | |
| `toast` | PASS | |
| `skeleton` | PASS | |
| `progress` | PASS | |
| `loading-error-empty` | PASS | |
| `avatar` | PASS | |
| `chip` | PASS | |
| `icon-sets` | PASS | |
| `endo-companion` | PASS | |
| `orbit-border` | PASS | |
| `orbit-bg` | PASS | |
| `shell-foundation` | PASS | |
| `shell-navigation` | PASS | |
| `shell-effects` | PASS | |
| `landing-widgets` | PASS | |
| `motion-behaviors` | PASS | |
| `creative-scenes` | PASS | |
| `visual-engines` | PASS | |

**Primitive sections** (append after catalog sync — IDs from `PRIMITIVE_SECTION_IDS` in  
`src/features/base-components/catalog/sections/primitiveSections.options.ts`):

Run once per engagement:

```bash
npx vitest run src/features/base-components/__tests__/allCatalogOptionLiveness.test.tsx
```

If vitest passes, browser phase still required for screenshots; vitest failure → fix before continuing Phase 3.

For each primitive `sectionId` not listed above, add a row and URL `/us/studio/base-components/{id}`.
