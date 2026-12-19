# Phase 2 — Settings (all sections)

**Base URL pattern:** `http://127.0.0.1:3200/us/studio/settings/{sectionId}`

**Rules:**

- Do **not** Save destructive changes (delete culture, flush cache, run transfer restore, reset secrets).
- Prefer: load → screenshot → **one safe toggle/expand/tab** → screenshot → revert if dirty OR use read-only sections as-is.
- Sections with inline save (`hasDedicatedSettingsSave`) — interact without submitting secrets.

| sectionId | Safe probe | Verify |
|-----------|------------|--------|
| `server-functions` | Expand policy group / scroll form | Form loads, no API 5xx |
| `logs` | Change a non-persisted dropdown if present; do not Save unless revert | Controls bind |
| `email` | Open SMTP section fields (no send) | Fields render |
| `pwa` | Toggle a preview-only switch then revert | Dirty state works |
| `cache` | **Test connection** only if non-destructive in dev | Button responds |
| `auth` | Expand lockout / registration panels | No crash |
| `jwt-secrets` | View only — do not rotate keys | Masked values / empty state |
| `identity-providers` | Open add-provider flow → Cancel | Modal opens/closes |
| `cultures` | Select culture row / open editor → Cancel | Grid/list loads |
| `web-fonts` | Open upload UI → Cancel | No crash |
| `feedback` | Toggle enable switch (revert) | Switch works |
| `ai-models` | Switch model list tab / expand provider | List loads |
| `mcp-servers` | Open create → Cancel | Dialog OK |
| `eua-assist` | Toggle non-destructive flag (revert) | Inline save or dirty bar |
| `profile-fields` | Expand field group | Tree/grid visible |
| `user-attributes` | Open attribute modal → Cancel | CRUD shell OK |
| `role-attributes` | Same as user-attributes | |
| `session-context` | Toggle one source checkbox (revert) | |
| `node-identity` | Edit display name field (revert) | Inline persistence UI |
| `node-runtime` | View port/log fields only | |
| `platform-transfer` | Load catalog list only — **no export/import** | Catalog API 200 |

**Screenshot each section:** `settings-{sectionId}-loaded.png`  
If probe opens overlay: `settings-{sectionId}-probe.png`

Update [`QUEUE.md`](./QUEUE.md) Phase 2 rows as you go.
