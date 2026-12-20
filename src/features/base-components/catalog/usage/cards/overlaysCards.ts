import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/**
 * Usage cards — Overlays family (floating panel, dialog, create/edit, confirm, wizard, popover & tooltip).
 * Dialog anatomy and destructive-confirm rules: docs/standards/ui-dialog.md.
 */
export const OVERLAYS_USAGE_CARDS = [
  {
    componentId: 'floating-panel',
    useWhen: [
      'Movable, non-blocking tools that sit over a canvas or editor while the user keeps working underneath (FloatingPanelShell), such as a designer inspector or a Data Studio helper.',
      'A tool window that needs bounded geometry, its own scroll owner and optional drag, resize, maximize or snap.',
    ],
    avoidWhen: [
      { when: 'A blocking task that needs modal focus containment and a Save or Cancel decision.', instead: 'dialog' },
      { when: 'Persistent chrome pinned to one edge of the layout that should never cover content.', instead: 'dock-pane' },
      { when: 'A short contextual hint or a small picker anchored to one trigger.', instead: 'popover-tooltip' },
      { when: 'Read-only details shown beside a list or record editor — use the inspector rail (ui-inspector-rail.md) instead of a floating window.' },
    ],
    states: ['focus', 'disabled', 'overflow', 'phone', 'rtl'],
    ux: [
      'The panel always stays inside its bounds (viewport or parent) after drag, resize and window resize; it can never be lost off-screen.',
      'Exactly one region scrolls — the body — while the header and footer stay fixed (bodyMode scroll or fill, never nested scrollbars).',
      'Escape or the Close button closes the panel and returns focus to the control that opened it.',
      'The title names the tool ("Field properties"), not the action, and header actions are icon buttons with tooltips, at most three.',
      'On phone the panel is not draggable; it opens docked full-width at the bottom or as a sheet instead.',
      'Position uses logical start and end, so a start-docked panel opens on the right in RTL.',
    ],
    look: [
      'Surface stays neutral (white body, slate header) with SHADOW_FLOATING (shadow-lg) and rounded-lg (8px); no page scrim behind it.',
      'Header title 20px bold (DIALOG_PRIMARY_HEADER_TITLE_CLASS); band and footer text 12px slate-500.',
      'Accent appears only on focus rings and an active tool toggle inside the panel, never on the panel header fill.',
      'A footer has at most one filled primary action; other actions stay secondary or utility.',
    ],
    accessibility: [
      'The panel has role="dialog" with aria-modal="false" and an accessible name from its title.',
      'Drag and resize handles have keyboard alternatives (arrow keys or a maximize toggle) and a visible focus ring.',
      'Close and header icon buttons have aria-labels and at least 24×24 px targets.',
    ],
    examples: {
      do: [
        'Component Designer → property inspector as a floating panel the designer can drag away from the selected element.',
        'Data Studio modeler → SQL helper that stays open while the user edits table columns.',
      ],
      dont: [
        'A floating panel that blocks the page with a scrim and asks "Delete this table?".',
        'A floating panel restored from storage at coordinates outside the current window.',
      ],
    },
    evidence: ['wai-aria-apg-dialog', 'fluent-components', 'material-components', 'wcag-target-size'],
  },
  {
    componentId: 'dialog',
    useWhen: [
      'Focused modal work that must be finished or dismissed before the page continues (AppDialogShell with DialogPrimaryHeader, DialogBody, DialogFooter).',
      'An informational, acknowledgment or progress message that needs the user\'s attention right now and has explicit dismissal and focus return.',
    ],
    avoidWhen: [
      { when: 'Creating or editing a record with a form, validation and a dirty-state guard.', instead: 'create-edit' },
      { when: 'Confirming a delete or another consequential action.', instead: 'confirm' },
      { when: 'A long or multi-step task whose steps depend on each other.', instead: 'wizard' },
      { when: 'Non-blocking contextual information or a hint next to a control.', instead: 'popover-tooltip' },
      { when: 'Transient success feedback after an action.', instead: 'toast' },
    ],
    states: ['focus', 'loading', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'Focus moves into the dialog on open (safe defaults: first field or the least destructive action) and returns to the opener on close.',
      'Escape and the Close button dismiss the dialog, but dismissal must never silently drop unsaved work.',
      'The title says what the dialog is for in sentence case ("Connection details"), never "Dialog" or "Info".',
      'Labeled footer buttons carry a leading 14px Lucide icon and verbs that name the result ("Save changes", "Close"); never "OK" for a consequential action.',
      'Footer order start to end: auxiliary actions (Delete, Reset) first, then Cancel, then the one primary at the end; Enter submits the primary only when it is not destructive.',
      'Loading shows inside the body with the footer actions disabled; errors show as a rose banner at the top of the body with a retry path.',
      'Long content scrolls inside DialogBody only; header and footer stay visible.',
      'On phone the dialog becomes full-width with the footer pinned to the bottom.',
    ],
    look: [
      'Header is a fixed h-10 band with a 16px semibold title, at most three icon-only header actions, and Close at the end.',
      'Body is white with p-[15px]; footer uses DIALOG_FOOTER_SURFACE_BG_CLASS (bg-slate-100/90); the shell uses rounded-lg and SHADOW_MODAL.',
      'The footer has at most one filled action (primary or create); Cancel and other actions stay secondary.',
      'The admin backdrop is a blurred slate scrim (tint faint, light or medium; blur soft or default), never a white overlay or 8px+ frost.',
    ],
    accessibility: [
      'role="dialog" with aria-modal="true" and aria-labelledby pointing at the visible title.',
      'Focus is trapped inside while open and returns to the triggering control on close.',
      'Close and header icon buttons have aria-labels and at least 24×24 px targets.',
    ],
    examples: {
      do: [
        'Server Functions → "Test result" dialog showing the response with a Close button and focus returning to the Run button.',
        'Portals → "Copy portal link" acknowledgment dialog with one primary Copy action.',
      ],
      dont: [
        'A dialog used for a tooltip-sized hint about a field.',
        'A dialog footer with three filled colored buttons.',
      ],
    },
    evidence: ['wai-aria-apg-dialog', 'nngroup-modal-dialogs', 'carbon-modal', 'fluent-components'],
  },
  {
    componentId: 'create-edit',
    useWhen: [
      'Creating or quick-editing a record with a handful of fields without leaving the list (CreateEditModalShell, CrudSet create and edit).',
      'A create step that must collect the kind, type or locale before the server creates the record and the app navigates to its full editor.',
      'Markdown, HTML or code content edited in a maximized dialog (MarkdownEditDialog, HtmlEditDialog).',
    ],
    avoidWhen: [
      { when: 'A short irreversible confirmation with no form fields.', instead: 'confirm' },
      { when: 'A long task with dependent steps, such as creating a package or a user with access.', instead: 'wizard' },
      { when: 'Editing a large record with many sections that the user works in for minutes — use a full-page record editor.', instead: 'edit-view' },
      { when: 'Read-only record details that need no input.', instead: 'dialog' },
    ],
    states: ['focus', 'invalid', 'loading', 'error', 'read-only', 'overflow', 'phone', 'rtl'],
    ux: [
      'The title names the action and the object ("Create portal", "Edit mount"); the primary button repeats the verb ("Create", "Save changes").',
      'Focus starts on the first editable field; Enter in a single-line field submits when the form is valid.',
      'A dirty form asks before closing via Escape, the Close button or Cancel; it never silently drops changes.',
      'Validation runs on submit and on blur after the first submit; a summary at the top of the body links to each invalid field.',
      'While saving, the primary button shows a spinner and both footer buttons are disabled; a save error shows a rose banner and keeps the user\'s input.',
      'Fields that select the editor (kind, format) are read-only after create.',
      'On phone the dialog becomes full-width, sections stack in one column, and the footer stays pinned.',
    ],
    look: [
      'Form groups use flat FormSection with a neutral slate ink bar — never bordered panel boxes or AppSurfaceBox around field groups.',
      'Field labels 14px regular, values 14px semibold, helper text 12px slate-500; the label-to-control gap is exactly 2px.',
      'Footer holds one filled create or primary action and a secondary Cancel, both size sm with leading icons.',
      'Body is white with p-[15px]; only data hosts (grids, JSON areas) get a bordered rounded-lg shell.',
    ],
    accessibility: [
      'Every field has a visible label tied to the control; required fields are marked by text, not color alone.',
      'Invalid fields set aria-invalid and reference their error text with aria-describedby; the validation summary is announced.',
      'Focus is trapped in the dialog and returns to the Create or Edit button that opened it.',
    ],
    examples: {
      do: [
        'Portals list → "Create portal" dialog with name and mount path, Create button, and a dirty guard on Escape.',
        'Data Studio → "New Data API" collects table and kind, posts, then navigates to the new item\'s editor.',
      ],
      dont: [
        'A create dialog that wraps each field group in a tinted bordered card.',
        'An edit dialog that closes on backdrop click and loses the typed changes.',
      ],
    },
    evidence: ['nngroup-modal-dialogs', 'carbon-modal', 'wai-aria-apg-dialog', 'nngroup-heuristics'],
  },
  {
    componentId: 'confirm',
    useWhen: [
      'Confirming a delete or another destructive or hard-to-reverse action before it runs (ConfirmDialogShell).',
      'Asking the user to confirm a consequential but safe change, such as unlocking or publishing, with a warning or primary tone.',
      'High-impact deletes that need a typed confirmation phrase or a list of affected items.',
    ],
    avoidWhen: [
      { when: 'Collecting a full record form or several inputs.', instead: 'create-edit' },
      { when: 'Easily undoable actions — run them and offer Undo in a toast instead of asking first.', instead: 'toast' },
      { when: 'The browser window.confirm() prompt, which cannot be styled, translated or announced consistently — always use ConfirmDialogShell.' },
    ],
    states: ['focus', 'loading', 'error', 'phone', 'rtl'],
    ux: [
      'The message names the exact item ("Delete function \'getOrders\'?") and states the consequence in one line, including when it cannot be undone.',
      'For destructive confirms initial focus lands on Cancel, so Enter never deletes by accident.',
      'The confirm button is a verb that repeats the action ("Delete", "Publish"), never "Yes" or "OK".',
      'While the action runs the confirm button shows a spinner and both buttons are disabled; on failure the dialog stays open with a rose error line and a retry.',
      'Typed confirmation enables the confirm button only when the phrase matches exactly.',
      'English body copy in RTL locales sits in a dir="ltr" text-start block to avoid bidi punctuation glitches.',
    ],
    look: [
      'Danger confirms use the rose header band (DialogPrimaryHeader tone="danger") with a rose 16px icon and a 16px semibold title.',
      'The body is flat typography on white — question, warning line, then the entity name in 12px font-mono — with no nested bordered boxes.',
      'Footer: secondary Cancel with the X icon, then one destructive confirm with the Trash2 icon at the end; focus starts on Cancel and Enter never deletes.',
      'Size sm by default; md or lg only for an impact list.',
    ],
    accessibility: [
      'role="alertdialog" with aria-labelledby on the title and aria-describedby on the consequence message.',
      'Danger is not conveyed by color alone — the title, icon and button label all say what will happen.',
      'Focus returns to the row or toolbar control that opened the confirm when it closes.',
    ],
    examples: {
      do: [
        'Server Functions → "Delete function" confirm naming the function in mono, focus on Cancel, red Delete button with a trash icon.',
        'Packages → "Uninstall package" confirm with a typed package name and an impact list of affected pages.',
      ],
      dont: [
        'A "Are you sure?" confirm that does not name what will be deleted.',
        'A delete confirm whose default focus is on the Delete button.',
      ],
    },
    evidence: ['wai-aria-apg-dialog', 'nngroup-modal-dialogs', 'carbon-modal', 'nngroup-heuristics'],
  },
  {
    componentId: 'wizard',
    useWhen: [
      'A long or multi-step task where later steps depend on earlier answers (StepWizardShell), such as creating a user with roles or building a package.',
      'A setup flow that needs per-step validation, visible progress and a final review before submit.',
    ],
    avoidWhen: [
      { when: 'Switching among peer content panels of one object — steps are not tabs.', instead: 'tabs' },
      { when: 'A short form of a few fields that fits on one screen.', instead: 'create-edit' },
      { when: 'Showing the progress of a process the user does not drive step by step.', instead: 'stepper' },
    ],
    states: ['focus', 'selected', 'disabled', 'invalid', 'loading', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'Next validates the current step and blocks advance with inline errors; Back never loses entered data.',
      'In linear mode future steps are not clickable; completed steps may be revisited.',
      'The final step names the outcome on the primary button ("Create user"), not "Finish" or "Next".',
      'The wizard resets its state every time it opens, and closing with entered data asks before discarding.',
      'Each step has a short title (≤ 3 words) and an optional one-line description in the description band.',
      'On phone the step list collapses to "Step 2 of 4" with the current title, and the footer stays pinned.',
      'Back and Next swap sides in RTL and their chevron icons mirror.',
    ],
    look: [
      'Layout order is title, step indicators, description band (bg-slate-200/50), white body, footer — no patterns or extra bands.',
      'The selected step uses the accent; completed steps show a check icon, not only a color change.',
      'Default size 5xl at h-[85vh]; the backdrop is the faint wizard scrim, never the 40% admin scrim.',
      'Footer has one filled action (Next or the final submit) at the end, Cancel before it, and Back at the start.',
    ],
    accessibility: [
      'The step list is an ordered list with aria-current="step" on the active step.',
      'Moving to a new step puts focus on that step\'s heading or first field and announces the step title.',
      'Step state (complete, current, error) is shown by icon and text, not color alone.',
    ],
    examples: {
      do: [
        'Users → "Create user" wizard: identity, roles, review, with "Create user" on the last step.',
        'Package Builder → steps for manifest, pages and review with validation before each Next.',
      ],
      dont: [
        'Settings sections presented as wizard steps the user must click through in order.',
        'A wizard where clicking step 4 skips the required fields of step 2.',
      ],
    },
    evidence: ['nngroup-modal-dialogs', 'carbon-components', 'material-components', 'wai-aria-apg-patterns'],
  },
  {
    componentId: 'popover-tooltip',
    useWhen: [
      'A short, noninteractive hint for an icon button or a truncated label (UiTooltip, FieldHintTooltip).',
      'Contextual content or a small picker anchored to one trigger that the user opens and dismisses (ShellResponsivePopover), such as a color swatch picker or a filter chooser.',
    ],
    avoidWhen: [
      { when: 'Blocking tasks that need a decision, a form or a dirty-state guard.', instead: 'dialog' },
      { when: 'Persistent page content the user must always see.', instead: 'surface-box' },
      { when: 'A list of commands triggered from a right-click or a row menu.', instead: 'context-menu' },
      { when: 'A preview card of a user or record shown on hover.', instead: 'hover-card' },
    ],
    states: ['hover', 'focus', 'disabled', 'overflow', 'phone', 'rtl'],
    ux: [
      'A tooltip holds plain text only (≤ 1 sentence), never links, buttons or inputs.',
      'Tooltips open on hover and keyboard focus after a short delay (about 500ms) and close on Escape or blur.',
      'Popovers open on click or Enter, move focus inside when they hold controls, and return focus to the trigger on close.',
      'Every icon-only button gets a tooltip that repeats its accessible name.',
      'Placement flips to stay in the viewport; start and end placements mirror in RTL.',
      'On phone, hover does not exist — essential hints must be reachable by tap, and popovers may open as a bottom sheet.',
    ],
    look: [
      'Tooltips are 12px text on a dark slate surface with rounded-md and no arrow decoration beyond the default.',
      'Popovers use a white surface, rounded-lg, SHADOW_FLOATING and no page scrim.',
      'No accent fills inside tooltips or popovers except focus rings and selected items in a picker.',
    ],
    accessibility: [
      'Tooltip text is linked to the trigger with aria-describedby and the trigger stays focusable.',
      'A popover with controls has role="dialog" and an accessible name, and Escape closes it.',
      'Content needed to complete a task is never available only on hover.',
    ],
    examples: {
      do: [
        'Grid toolbar → icon-only Refresh button with a "Refresh" tooltip on hover and focus.',
        'Appearance → accent swatch button that opens a popover color picker and returns focus on close.',
      ],
      dont: [
        'A tooltip containing a "Learn more" link the user cannot reach with the keyboard.',
        'A popover used to edit a full record with Save and Cancel.',
      ],
    },
    evidence: ['wai-aria-apg-patterns', 'react-aria', 'radix-dropdown-menu', 'nngroup-heuristics'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
