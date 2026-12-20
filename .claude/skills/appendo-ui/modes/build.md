# Mode: build

Make or change a surface so it passes the touchstone **before** it is called done — the check is part of building, not a later QA pass.

## Steps

1. **Anchor.** One surface (route + `pageKey`, or one dialog / wizard). State its single job in one sentence.
2. **Choose the widget.** Look up the data shape in the decision table ([`ui-design-system.md` §8](../../../../docs/standards/ui-design-system.md)) and read the **Usage** card of each candidate on `/studio/base-components` (use when, avoid when, states, look, accessibility). Pick by the card, not by habit.
3. **Read one shard** for the surface (see the table in [`SKILL.md`](../SKILL.md)).
4. **Compose from shared primitives** — they already carry the rules:
   - list toolbar: `ToolbarActionGroupWithRefresh` with `priority` and `iconOnly` from the allowlist; create via `intent: 'create'` (Plus + label from `lg`); selection actions via `ToolbarBatchBar`;
   - dialog: `AppDialogShell` / `CreateEditModalShell` / `ConfirmDialogShell`; auxiliary actions in `DialogFooter` `start`, then Cancel, then the one primary;
   - surfaces and text: constants from `surfaceClasses.ts` and `typographyRoles.ts` instead of new literal neutral, size or shadow classes;
   - grid: `AppTableGrid` with `presentation="auto"` and card roles for phone.
5. **Text.** Every visible string is a translation key with en / fa / ar values (`ui-i18n.md`); labels are verb + object in sentence case.
6. **States.** Build empty, loading and error, each telling the user what to do next.
7. **Touchstone.**
   - Run the guards: `npx vitest run scripts/ci/__tests__/uiStyleGuards.test.ts`. Fix new drift; if you removed drift elsewhere in the touched files, run `npm run guards:ui-style:update`.
   - Walk the rubric R1–R14 ([§11](../../../../docs/standards/ui-design-system.md)) against the running page in the browser, at desktop and at phone width, and in `ir` when the page shows text. Write down any P0/P1 and fix them.
   - For a new page or a large change, run one critic round from [`SKILL.md`](../SKILL.md) §Critic step on fresh screenshots.
8. **Finish** as in [`SKILL.md`](../SKILL.md) §Finish, including the touchstone line.

## Do not

- Do not invent a visual identity, font or palette for Studio or a package page; portal skins come from the Theme Designer.
- Do not hand-build a toolbar, footer or control that a shared primitive already covers.
- Do not call the surface done on "the code looks right" — the rubric is answered against the running page.
