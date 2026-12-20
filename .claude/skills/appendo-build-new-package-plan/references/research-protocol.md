# Research protocol — external domain research + AppEndO pruning

Goal: turn "build a CRM package" into the same kind of grounded, opinionated design the reference package got —
one informed by how real products solve this domain and by which classic mistakes to avoid —
without turning the plan into a copy of any single product's data model.

Run this before drafting the domain model section. Budget it: this is a bounded research pass,
not an open-ended literature review. Two to four competitor scans plus one synthesis pass is
enough.

## Step 1 — Identify references

Pick, for the target domain:
- 2–4 leading commercial/SaaS products (the ones a buyer would actually compare against).
- 1–2 open-source alternatives (their data models are often inspectable directly, which is
  higher-signal than marketing pages).

Use WebSearch with queries shaped like:
- `"<domain>" software leaders comparison <current year>`
- `open source <domain> data model` / `open source <domain> schema`
- `<domain> entity relationship diagram`
- `<domain> common pitfalls` / `"<domain>" anti-patterns` / `why <domain> implementations fail`

For an internal-tooling package (not a content/business domain — e.g. a Studio admin tool),
substitute competitor SaaS with comparable internal-tool categories (e.g. for a DB tooling
package: DBeaver, TablePlus, Retool) and skip straight to Step 3's ownership pass, since the
"classic pain points" step matters most for business-domain packages.

## Step 2 — Extract, per reference

For each product/project scanned, capture only what's reusable as design input:

1. **Core entities** — the nouns that recur across the references (a CRM will keep surfacing
   Lead/Contact/Account/Opportunity/Activity, for instance).
2. **Lifecycle / workflow** — the state machine each entity goes through (e.g. Lead →
   Qualified → Opportunity → Won/Lost).
3. **Notorious complexity source** — the thing users/integrators complain about: overly generic
   custom-field engines, forced multi-object hierarchies, mandatory heavyweight approval chains,
   plugin marketplaces that fragment the UX, etc. This is the raw material for the "classic pain
   points" table.

Do not import a competitor's exact schema. The point is recognizing recurring *concepts* and
recurring *mistakes*, not cloning a vendor's table design.

## Step 3 — AppEndO ownership pass (the pruning filter)

For every candidate entity/feature gathered in Step 2, ask: **does an adjacent AppEndO
subsystem already own this?** Cut anything with a better owner — this is exactly how the reference package
dropped Event/Product/Person/Form/Page from its own scope. Default ownership map:

| Concern | Owner |
|---|---|
| Calendar events, bookings, appointments | Calendar |
| Products, pricing, inventory, orders/invoices | Commerce |
| People/organizations as a shared directory entity | Contacts |
| Site pages, navigation, rendering, page builder | Portals · Component Designer |
| Heavy multi-step approval chains | Workflow Engine |
| General file/media library | File Manager |
| Any picklist/lookup value | Base Info (this package still gets its own root + categories — Base Info owns *storage*, not the taxonomy design) |
| Bulk email / push notifications | Newsletter & Push |
| Ticketing/support conversation threads (if the new package is not itself a support tool) | CRM & Support package, once it exists |

If the domain has a concern with no existing AppEndO owner and no clean adjacent-subsystem fit,
it stays in scope — note that explicitly rather than silently absorbing it.

What survives this pass becomes:
- The **ownership table** in the generated plan (mirrors the reference plan's "دغدغه / مالک" table).
- The **out-of-scope list** (mirrors the reference plan's "خارج از اسکوپ (سخت)" section) — list what got cut
  and who owns it, so the decision reads as deliberate, not an oversight.

## Step 4 — Build the classic-pain-points table

For each notorious complexity source gathered in Step 2, write one row of:

`classic pain point | root cause | AppEndO decision for this domain`

matching the reference plan's "دردهای کلاسیک و تصمیم‌های ما" table shape. Every AppEndO decision must be
traceable to a rule in `appendo-conventions.md` (one shared record shape instead of EAV, Base
Info instead of a parallel settings screen, Sequelize-only instead of a plugin query layer,
etc.) — the pain-points table is where those general rules get applied to this specific domain,
not a new source of rules.

## Step 5 — Entity shortlist → domain model input

Reduce the surviving entities (post-pruning) to the smallest set that captures the domain's
actual job — the reference package kept five tables, not the dozen a
full-featured product would have. Prefer:
- One shared record shape per concept, with a labeled type/kind field over separate tables
  per subtype.
- Narrow, intentional history (snapshot on meaningful change) over unbounded audit logs.
- Manual operator-driven relations over auto-suggested ones, unless the domain has an obvious
  deterministic rule for them.

Hand this shortlist to `section-skeleton.md` §Domain model.
