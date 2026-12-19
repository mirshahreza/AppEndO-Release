# App smoke pass — nested editor & modal probes

Prefer **direct URL** for nested editors (tests routing + shell). Use UI open only when URL needs a real id from data.

Canonical URL shapes: [`docs/standards/deep-linking.md`](../../../docs/standards/deep-linking.md).

## T3 — `edit/new` (safe default)

| pageKey | T3 URL |
|---------|--------|
| `server-functions` | `/us/studio/server-functions/edit/new` |
| `idea-foundry` | `/us/studio/idea-foundry/edit/new` |
| `workflows` | `/us/studio/workflows/edit/new` |
| `client-components` | `/us/studio/client-components/edit/new` |
| `workbooks` | `/us/studio/workbooks/edit/new` |

If `new` route 404s or redirects, log in `ROUTES.md` Notes and stay at T2 for that page until routing is fixed.

## T3 — fixture slug (dev seed may exist)

| pageKey | T3 URL | When to skip |
|---------|--------|--------------|
| `workflows` | `/us/studio/workflows/edit/order-approval` | Skip if list empty and `new` already PASS |
| `data-studio` | `/us/studio/data-studio/edit/{objectName}` | Skip unless operator names a model or seed object |

## T2 — Create / dialog labels (snapshot search)

Common toolbar button names (English UI):

- `Create`, `Add`, `New`, `Install`, `Enqueue`, `Add portal`, `Add navigation`

Close with **Cancel**, **Close**, or `Escape` — do not **Save**, **Delete**, **Flush**, or **Publish**.

## T2 — Shell drawer

1. Open account / profile control in header.
2. Navigate to **My APIs** (`my-apis`) or **My Feedback** when those rows are `pending` in the queue (avoids duplicate T0 if already done).

## Settings sections (one per smoke visit)

Rotate across engagements; default first tab plus **one** of:

- Settings attributes
- AI Models
- MCP Servers
- Cultures
- Web fonts

Do not toggle destructive actions (reset culture, delete server).
