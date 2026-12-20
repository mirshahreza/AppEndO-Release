import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/**
 * Usage cards — Designer primitives, part A (overlays, text, layout, HTML, query hosts,
 * navigation helpers, tree pickers). Living samples: `src/features/base-components/primitives/`.
 */
export const PRIMITIVES_A_USAGE_CARDS = [
  {
    componentId: 'drawer',
    useWhen: [
      'An edge-docked overlay for a secondary task that keeps the page visible behind it, such as filters, a record preview or a short settings panel.',
      'Side content too long for a popover but not worth a separate page, opened from a toolbar or row action.',
    ],
    avoidWhen: [
      { when: 'A blocking task that must be finished or cancelled before anything else, such as a delete confirm or a short create form.', instead: 'dialog' },
      { when: 'Read-only details that should stay open beside a list or nested editor while the user keeps working.', instead: 'dock-pane' },
      { when: 'Primary route navigation for the portal or Studio shell.', instead: 'sidebar-menu' },
    ],
    states: ['focus', 'loading', 'empty', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'Placement uses logical sides: "end" opens on the right in LTR and on the left in RTL, so never hard-code left or right.',
      'Escape, the close button and a scrim click all close the drawer, and focus returns to the control that opened it.',
      'The drawer header names the task or the record ("Filters", "Invoice 1042"), not a generic "Details".',
      'The body scrolls on its own while the header and any footer actions stay pinned.',
      'On phone the drawer becomes full width so content never sits in a sliver beside the scrim.',
    ],
    look: [
      'Drawer body is a neutral white surface with a single border-s or border-e divider and SHADOW_FLOATING, never tinted by a hue.',
      'Title is 16px semibold and body copy 14px regular; width stays between 320px and 480px on desktop.',
      'A drawer footer follows the one colored action rule: at most one primary or create button, the rest secondary.',
    ],
    accessibility: [
      'A modal drawer uses role="dialog" with aria-modal and aria-labelledby pointing at its title, and traps focus while open.',
      'The close button has an accessible name ("Close filters") and a target of at least 24×24 px.',
    ],
    examples: {
      do: [
        'Grid toolbar "Filters" button opening an end-side drawer with field filters and one "Apply" button.',
        'Portal order list opening a drawer preview of the order without leaving the list.',
      ],
      dont: [
        'A drawer that holds the whole create-invoice wizard with five steps.',
        'A drawer hard-coded to slide in from the right that covers the sidebar in Persian.',
      ],
    },
    evidence: ['wai-aria-apg-dialog', 'nngroup-modal-dialogs', 'fluent-components', 'material-components'],
  },
  {
    componentId: 'otp-input',
    useWhen: [
      'Entering a short one-time verification code of 4, 6 or 8 digits sent by SMS, email or an authenticator app.',
    ],
    avoidWhen: [
      { when: 'Any reusable secret such as a password, PIN that is stored, or API key.', instead: 'text-fields' },
      { when: 'Identifiers with their own grammar such as a version number or slug.', instead: 'structured-fields' },
      { when: 'Long numeric values such as a national ID or phone number split into boxes.', instead: 'phone-number' },
    ],
    states: ['focus', 'disabled', 'invalid', 'loading', 'error', 'phone', 'rtl'],
    ux: [
      'Typing a digit moves focus to the next box, Backspace on an empty box moves back, and pasting a full code fills every box.',
      'Inputs use inputMode="numeric" and autocomplete="one-time-code" so phones offer the code from the message.',
      'The code submits automatically when the last digit is entered, then shows a loading state until the server answers.',
      'A wrong or expired code clears the boxes, moves focus to the first one and shows the error below the group with a resend action.',
      'Digits always run left to right, even in RTL pages, because codes are read in Latin digit order.',
    ],
    look: [
      'Each box is a 6px control-radius input with 14px semibold digits and an 8px gap between boxes.',
      'Focus uses the accent border and the invalid state uses the red status border on every box, never a filled red background.',
      'The label above the group is a 14px regular field label, and helper text such as "Sent to the number ending 42" is 12px.',
    ],
    accessibility: [
      'The group has one accessible name from its label, and each box is named "Digit N of M".',
      'The error message is linked to the group with aria-describedby and announced when it appears.',
      'Each box is at least 40×40 px so it meets the WCAG 2.2 target size on phone.',
    ],
    examples: {
      do: [
        'Portal sign-in second step with a 6-digit code, paste support and a "Resend code" link after 60 seconds.',
      ],
      dont: [
        'Six separate boxes for a password reset that asks for the old password.',
        'An OTP field that keeps the wrong digits on screen after the server rejects them.',
      ],
    },
    evidence: ['wcag-22', 'wcag-target-size', 'material-components', 'apple-hig-components'],
  },
  {
    componentId: 'code-editor',
    useWhen: [
      'Editing source text where monospace, line numbers and syntax color matter: TypeScript, JavaScript or JSON for server functions, mappings and config blobs.',
      'Showing generated code or JSON payloads read-only so the user can inspect and copy them.',
    ],
    avoidWhen: [
      { when: 'Prose that users format with headings and lists.', instead: 'markdown-editor' },
      { when: 'Rich content authored visually for a page or email.', instead: 'html-editor' },
      { when: 'A short single-line identifier or expression such as a slug.', instead: 'structured-fields' },
      { when: 'A short code sample on a docs or help page that only needs a copy button.', instead: 'snippet' },
    ],
    states: ['focus', 'read-only', 'invalid', 'loading', 'error', 'overflow', 'rtl'],
    ux: [
      'The editor always runs left to right with an explicit dir="ltr", even inside RTL pages, because code is never mirrored.',
      'Tab indents inside the editor and Escape then Tab leaves it, so keyboard users are never trapped.',
      'Parse errors for JSON show inline at the line and in a short message under the editor before Save is allowed.',
      'Large content scrolls inside a fixed-height host with its own scrollbar instead of growing the page without limit.',
      'Read-only mode keeps selection and copy working and shows a copy action in the header.',
    ],
    look: [
      'Code uses font-mono at 12px with a 6px or 8px radius frame and a neutral slate border.',
      'The language label sits in a 12px header strip; the retired 10px label in the living sample must not be copied.',
      'Syntax colors stay inside the editor; the editor frame and header never take the accent.',
    ],
    accessibility: [
      'The editor has an accessible name from a visible label such as "Function body", not just a placeholder.',
      'Syntax and selection colors keep at least 4.5:1 contrast against the editor background in every color mode.',
    ],
    examples: {
      do: [
        'Server Functions editor with TypeScript highlighting, LTR inside the Persian shell, and a JSON parse error shown at its line.',
      ],
      dont: [
        'A plain textarea for a 200-line JSON config.',
        'A code editor that flips to RTL and right-aligns the code in the Arabic UI.',
      ],
    },
    evidence: ['wcag-22', 'fluent-components', 'heroui-components'],
  },
  {
    componentId: 'plain-text',
    useWhen: [
      'A short inline text node inside a Designer layout: a value, a caption or a sentence that needs no heading role.',
      'Body copy at 14px regular, or caption text at 12px regular for meta such as timestamps and helper notes.',
    ],
    avoidWhen: [
      { when: 'A title that names a section or region.', instead: 'heading' },
      { when: 'An introductory paragraph that sets up a landing or dashboard section.', instead: 'typography-lead' },
      { when: 'Label and value pairs for a record.', instead: 'description-list' },
      { when: 'Formatted content with lists, links and emphasis.', instead: 'markdown-editor' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Visible text always comes from a translation key; the Designer stores the key and never a hard-coded string.',
      'Long values wrap; when a single line is required, truncate with an ellipsis and expose the full text on hover and focus.',
      'Text uses dir="auto" when it holds user data so mixed Persian and English values render in the right order.',
    ],
    look: [
      'Body is 14px weight 400 in slate-700 or slate-900; caption is 12px weight 400 in slate-500; values may use weight 600.',
      'No other sizes and never weight 500, and no text-[Npx] arbitrary sizes.',
      'Color comes only from Tier 3 status hues when the text is a status, otherwise neutral slate.',
    ],
    accessibility: [
      'Body text keeps at least 4.5:1 contrast; slate-400 is not allowed for readable text on white.',
      'Status text does not rely on color alone and names the state in words.',
    ],
    examples: {
      do: [
        'Package dashboard card caption "Updated 5 min ago" in 12px slate-500 under a 14px value.',
      ],
      dont: [
        'A bold 18px plain-text node used as a section title instead of a heading.',
      ],
    },
    evidence: ['wcag-22', 'fluent-components', 'material-components'],
  },
  {
    componentId: 'heading',
    useWhen: [
      'A title that names a page, region or section in a Designer page, with a real heading level for document outline.',
      'Page title at 20px bold, or subtitle for a panel, dialog subsection or named group at 16px semibold.',
    ],
    avoidWhen: [
      { when: 'Bold body text used for emphasis inside a paragraph.', instead: 'plain-text' },
      { when: 'A form group header with the ink bar inside a record form.', instead: 'field-container' },
      { when: 'The shell page title that the Studio or portal header already renders.', instead: 'shell-navigation' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Heading levels follow the outline without skipping: one h1 per page, h2 for sections, h3 for subsections; pick the level by structure, not by size.',
      'Copy is sentence case and names the content ("Open invoices"), never a decorative phrase.',
      'Long headings wrap on phone rather than truncating, so the meaning is never cut.',
    ],
    look: [
      'Only two heading sizes exist: 20px weight 700 for page titles and 16px weight 600 for subtitles; h3 and below reuse 16px or 14px semibold.',
      'Headings are neutral slate-900; accent and Tier 2 hues belong on an icon beside the title, not on the title text.',
      'An icon beside a heading sits in an inline-flex row with gap-2 at h-4 or h-5 size.',
    ],
    accessibility: [
      'Uses a real h1–h6 element (or role="heading" with aria-level) so screen reader users can jump between sections.',
      'A visual heading that labels a region is referenced by that region with aria-labelledby.',
    ],
    examples: {
      do: [
        'Package dashboard page with one h1 "Sales overview" at 20px and h2 section titles at 16px semibold.',
      ],
      dont: [
        'An h1 at 28px with an accent-colored title and three more sizes on the same screen.',
        'An h4 chosen only because it looked the right size under an h2.',
      ],
    },
    evidence: ['wcag-22', 'fluent-components', 'material-components', 'apple-hig-components'],
  },
  {
    componentId: 'flex-row',
    useWhen: [
      'Placing a few siblings side by side with one gap, such as an icon and a label, a value and a badge, or two buttons.',
      'A row whose children keep their own widths and may wrap onto a second line on narrow screens.',
    ],
    avoidWhen: [
      { when: 'Equal-width columns that must line up across rows.', instead: 'grid-2' },
      { when: 'A row of page actions with priority and overflow.', instead: 'toolbar' },
      { when: 'A set of cards that should reflow by content width.', instead: 'responsive-card-grid' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Rows wrap (flex-wrap) or stack into a column on phone when the children cannot fit at 360px width.',
      'Order follows reading direction automatically; never reverse it with flex-row-reverse to fake RTL.',
      'Use justify-between for title-plus-actions rows instead of a spacer element.',
    ],
    look: [
      'Gap comes from the 4px scale only: gap-1 tight chips, gap-2 icon and label, gap-3 default, gap-4 loose groups.',
      'A flex row adds no border, background or shadow of its own; it is pure layout.',
      'Children align with items-center for mixed text and icons, items-start for multi-line text.',
    ],
    accessibility: [
      'Visual order matches DOM order so keyboard focus moves in the same direction as reading.',
    ],
    examples: {
      do: [
        'A status chip and a date in one flex row with gap-2 that wraps under 360px.',
      ],
      dont: [
        'A flex row of seven buttons with no overflow menu that scrolls sideways on phone.',
        'Margins like ml-3 between children instead of the row gap.',
      ],
    },
    evidence: ['material-components', 'fluent-components'],
  },
  {
    componentId: 'flex-column',
    useWhen: [
      'Stacking a few siblings vertically with one gap and the option to stretch or center them on the cross axis.',
      'A column that must fill its host height (h-full) so a footer or action can sit at the bottom with mt-auto.',
    ],
    avoidWhen: [
      { when: 'A plain vertical list of fields with the default tight spacing.', instead: 'stack-compact' },
      { when: 'Page regions with header, aside and footer.', instead: 'component-layout' },
      { when: 'Repeated rows of records that need columns and sorting.', instead: 'grid' },
    ],
    states: ['overflow', 'phone'],
    ux: [
      'The column owns its gap; children never add their own top or bottom margins.',
      'When the column fills a fixed height, exactly one child scrolls (scroll-area) instead of the whole column overflowing.',
    ],
    look: [
      'Gap from gap-1 to gap-4 only; gap-3 is the default between unrelated blocks.',
      'No background, border or shadow; surfaces come from surface-box or a card.',
    ],
    accessibility: [
      'DOM order equals visual order; never reorder children with order-* classes.',
    ],
    examples: {
      do: [
        'A dashboard card body as a flex column: value, caption, then a link pushed to the bottom with mt-auto.',
      ],
      dont: [
        'Nested flex columns five deep, each adding padding, to build a simple form.',
      ],
    },
    evidence: ['material-components', 'fluent-components'],
  },
  {
    componentId: 'grid-2',
    useWhen: [
      'Two equal columns of related content side by side on desktop, such as two short field groups or a chart beside its legend table.',
    ],
    avoidWhen: [
      { when: 'Cards whose count is not fixed and should reflow by width.', instead: 'responsive-card-grid' },
      { when: 'Fields of a record form, where Edit / View already lays out columns.', instead: 'edit-view' },
      { when: 'A main area with a resizable side panel.', instead: 'split-pane' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Collapses to one column below the tablet breakpoint (md) so neither column is squeezed under 280px.',
      'Content in the first column comes first in DOM and reading order, which puts it on the right in RTL.',
    ],
    look: [
      'Gap is gap-2, gap-3 or gap-4 from the 4px scale; gap-3 is the default.',
      'The grid has no surface of its own; each cell may hold a neutral card.',
    ],
    accessibility: [
      'Stacked order on phone keeps the same logical order as desktop.',
    ],
    examples: {
      do: [
        'Settings page with "Delivery" and "Notifications" field groups side by side, stacking on phone.',
      ],
      dont: [
        'A fixed two-column grid that keeps two 160px columns on a phone.',
      ],
    },
    evidence: ['material-components', 'fluent-components'],
  },
  {
    componentId: 'grid-3',
    useWhen: [
      'Exactly three equal blocks on desktop, such as three KPI tiles or three feature summaries on a landing section.',
    ],
    avoidWhen: [
      { when: 'A variable number of cards from data.', instead: 'responsive-card-grid' },
      { when: 'Two equal columns.', instead: 'grid-2' },
      { when: 'Comparable records with many fields.', instead: 'grid' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Goes to one column on phone and two or one on tablet, never three columns below 768px.',
      'All three cells hold the same kind of content so the row reads as one set.',
    ],
    look: [
      'Gap is gap-2, gap-3 or gap-4; cells stretch to equal height and stay neutral surfaces.',
      'No per-cell hue backgrounds; any category color sits on the cell icon or badge.',
    ],
    accessibility: [
      'Reading order runs across the row in the page direction, then down, matching DOM order.',
    ],
    examples: {
      do: [
        'Portal home with three stat-trend tiles in a grid-3 that stacks on phone.',
      ],
      dont: [
        'Three cells where one is a chart, one a form and one a toolbar.',
      ],
    },
    evidence: ['material-components', 'nngroup-cards'],
  },
  {
    componentId: 'columns',
    useWhen: [
      'A Designer layout that needs 2, 3 or 4 equal column slots chosen by a setting rather than a fixed grid primitive.',
    ],
    avoidWhen: [
      { when: 'A fixed two-column layout.', instead: 'grid-2' },
      { when: 'Cards that should reflow by content width instead of a fixed count.', instead: 'responsive-card-grid' },
      { when: 'Page regions with header, aside and footer.', instead: 'component-layout' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Column count drops as the viewport shrinks: 4 becomes 2 on tablet and every count becomes 1 on phone.',
      'Four columns are only for short items such as stat tiles; text paragraphs never go four across.',
    ],
    look: [
      'Gap uses the 4px scale with gap-3 by default; columns have no borders or tints.',
      'Each column keeps a minimum of about 200px; if it cannot, reduce the count.',
    ],
    accessibility: [
      'Content order is the same at every breakpoint so screen reader and keyboard order never change.',
    ],
    examples: {
      do: [
        'A package report page with four KPI tiles in a 4-column layout that becomes two on tablet.',
      ],
      dont: [
        'Four columns of long paragraphs on a 1280px screen.',
      ],
    },
    evidence: ['material-components', 'fluent-components'],
  },
  {
    componentId: 'stack-compact',
    useWhen: [
      'A tight vertical stack (gap-1 or gap-2) of closely related lines, such as a label and its value, or a title and its caption.',
    ],
    avoidWhen: [
      { when: 'Separate sections or cards that need breathing room.', instead: 'stack-relaxed' },
      { when: 'Term and detail rows of a record.', instead: 'description-list' },
    ],
    states: ['overflow', 'rtl'],
    ux: [
      'Holds one idea per stack; unrelated blocks go in a relaxed stack so grouping is visible from spacing.',
      'Children never add their own vertical margins on top of the stack gap.',
    ],
    look: [
      'Gap is gap-1 (4px) or gap-2 (8px) only.',
      'Mixes at most two type roles, usually 14px body over 12px caption.',
    ],
    accessibility: [
      'Related lines stay adjacent in DOM order so screen readers read them together.',
    ],
    examples: {
      do: [
        'User card: name at 14px semibold over the role at 12px slate-500 in a compact stack.',
      ],
      dont: [
        'A compact stack of three cards that visually run into each other.',
      ],
    },
    evidence: ['material-components', 'fluent-components'],
  },
  {
    componentId: 'stack-relaxed',
    useWhen: [
      'A roomy vertical stack (gap-3 to gap-6) of separate blocks, such as page sections, cards or form groups.',
    ],
    avoidWhen: [
      { when: 'Lines that belong to the same item.', instead: 'stack-compact' },
      { when: 'Page regions with header, aside and footer.', instead: 'component-layout' },
    ],
    states: ['overflow', 'phone'],
    ux: [
      'Use one relaxed gap per page level so sections are spaced consistently.',
      'On phone keep the gap at gap-3 or gap-4 so content does not drift apart.',
    ],
    look: [
      'Gap is gap-3, gap-4 or gap-6 from the 4px scale; gap-4 is the default between sections.',
      'The stack has no background; sections inside it carry their own neutral surfaces.',
    ],
    accessibility: [
      'Each block in the stack that is a region has its own heading so the spacing is not the only grouping cue.',
    ],
    examples: {
      do: [
        'Portal profile page: identity card, contact section and security section in a gap-4 relaxed stack.',
      ],
      dont: [
        'A relaxed stack between a field label and its input.',
      ],
    },
    evidence: ['material-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'center',
    useWhen: [
      'Centering a single child on both axes inside a host with a minimum height, such as a short message, a spinner or a logo.',
    ],
    avoidWhen: [
      { when: 'A loading, error or empty message for a list or panel.', instead: 'loading-error-empty' },
      { when: 'Centering a column of body text across the page width.', instead: 'wrapper' },
    ],
    states: ['loading', 'empty', 'phone'],
    ux: [
      'Centers one child; several children go in a flex column inside the center host.',
      'The minimum height (min-h-16, min-h-24 or min-h-40) is set so the layout does not jump when content loads.',
    ],
    look: [
      'No surface, border or shadow of its own; it only positions.',
      'Centered text is short (one or two lines); long paragraphs stay start-aligned.',
    ],
    accessibility: [
      'A centered status or spinner still has text or an accessible name, not just a visual mark.',
    ],
    examples: {
      do: [
        'A centered portal logo and sign-in card on the login page.',
      ],
      dont: [
        'A hand-built centered "No data" message instead of SectionEmptyState.',
      ],
    },
    evidence: ['material-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'wrapper',
    useWhen: [
      'Constraining content to a readable or page width (max-w-3xl for text, max-w-5xl for forms) without adding any chrome.',
    ],
    avoidWhen: [
      { when: 'A visible grouping surface with a border or title.', instead: 'surface-box' },
      { when: 'A semantic region of the page that needs a landmark or label.', instead: 'html-section' },
    ],
    states: ['phone', 'rtl'],
    ux: [
      'A wrapper only limits width; it never sets colors, borders or scroll.',
      'Use one width wrapper per content column instead of nesting wrappers.',
    ],
    look: [
      'Width comes from w-full, max-w-3xl or max-w-5xl; long-form text stays near 70 characters per line.',
      'Horizontal padding, when needed, uses logical ps-/pe- or px- classes from the 4px scale.',
    ],
    accessibility: [
      'Adds no role; if the wrapped content is a landmark, use the semantic element instead.',
    ],
    examples: {
      do: [
        'Package help page body in a max-w-3xl wrapper so lines stay readable on wide monitors.',
      ],
      dont: [
        'Three nested wrappers each with its own padding and border to make a card.',
      ],
    },
    evidence: ['material-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'sticky-bar',
    useWhen: [
      'A bar of summary or actions that must stay visible at the top or bottom of a scroll host, such as a long form footer with Save.',
      'A bottom action bar on phone for the one primary action of a long page.',
    ],
    avoidWhen: [
      { when: 'Page actions with priority and overflow at the top of a list.', instead: 'toolbar' },
      { when: 'A full side pane pinned to an edge of the layout.', instead: 'dock-pane' },
      { when: 'Any positioned child that is not a bar.', instead: 'sticky' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Only one sticky bar per edge per scroll host, and it never covers focused fields: the scroll host gets matching scroll padding.',
      'A bottom bar holds at most one primary action plus secondary ones, matching the dialog footer rule.',
      'The bar sticks inside its own scroll host, not the window, so the shell header is never covered.',
    ],
    look: [
      'Neutral white surface with a single border-b (top) or border-t (bottom) divider and no shadow at rest.',
      'Bar text is 14px; actions use AppButton sizes, with at most one accent-filled button.',
    ],
    accessibility: [
      'Content behind the bar stays reachable: focus scrolling leaves the focused element fully visible (WCAG 2.2 focus not obscured).',
      'If the bar is a set of actions it has role="toolbar" or a region label.',
    ],
    examples: {
      do: [
        'Long settings form with a sticky bottom bar holding "Save" and "Discard changes".',
      ],
      dont: [
        'A sticky top bar and a sticky toolbar stacked under the shell header, eating a third of a phone screen.',
      ],
    },
    evidence: ['wcag-22', 'material-components', 'apple-hig-components'],
  },
  {
    componentId: 'split-pane',
    useWhen: [
      'Two panes side by side or stacked where the user needs to resize the split, such as a list beside an editor or code beside a preview.',
    ],
    avoidWhen: [
      { when: 'A fixed two-column layout with no resizing.', instead: 'grid-2' },
      { when: 'A read-only inspector beside a nested editor.', instead: 'dock-pane' },
      { when: 'Media beside marketing copy on a landing section.', instead: 'split-media' },
    ],
    states: ['focus', 'overflow', 'phone', 'rtl'],
    ux: [
      'The splitter is draggable and keyboard operable: arrow keys move it in steps, Home and End collapse a side.',
      'Each pane scrolls on its own; the page itself does not scroll sideways.',
      'Both panes keep a minimum size so neither can be dragged to an unreadable sliver.',
      'On phone the split stacks into one column or becomes tabs, and the splitter is removed.',
      'In RTL the first pane sits on the right and dragging follows the pointer, not mirrored math.',
    ],
    look: [
      'The splitter is a 4px neutral slate-200 line that only takes the accent on hover, drag and focus.',
      'Panes are neutral surfaces with no shadow; the frame uses the 8px panel radius when it is not full bleed.',
    ],
    accessibility: [
      'The splitter has role="separator" with aria-orientation, aria-valuenow and an accessible name such as "Resize list".',
      'The splitter hit area is at least 24 px wide even when the drawn line is thinner.',
    ],
    examples: {
      do: [
        'Data API editor with the request on one side and the JSON response preview on the other, resizable.',
      ],
      dont: [
        'A split pane used for two static columns that nobody needs to resize.',
      ],
    },
    evidence: ['wai-aria-apg-patterns', 'wcag-target-size', 'fluent-components'],
  },
  {
    componentId: 'separator',
    useWhen: [
      'A thin horizontal or vertical line between groups that spacing alone cannot separate, such as menu groups or toolbar clusters.',
    ],
    avoidWhen: [
      { when: 'Separating every row of a list or every field of a form; use spacing instead.', instead: 'stack-relaxed' },
      { when: 'Adding empty space without a line.', instead: 'spacer' },
    ],
    states: ['phone', 'rtl'],
    ux: [
      'A separator divides groups, never single items; two separators in a row mean the grouping is wrong.',
      'Vertical separators in toolbars sit between action clusters and disappear when a cluster moves into overflow.',
    ],
    look: [
      'One pixel in neutral slate-200 (slate-700 on dark), never accent or a status hue.',
      'Horizontal separators get my-2 or my-3; vertical ones match the control height, not the full bar height.',
    ],
    accessibility: [
      'A meaningful divider uses role="separator"; a purely decorative line is aria-hidden.',
    ],
    examples: {
      do: [
        'Toolbar with a vertical separator between view actions and export actions.',
      ],
      dont: [
        'A colored 2px accent separator under every section heading.',
      ],
    },
    evidence: ['wai-aria-apg-toolbar', 'fluent-components'],
  },
  {
    componentId: 'spacer',
    useWhen: [
      'A fixed empty gap (h-2, h-4 or h-8) in a Designer layout where the parent cannot own the spacing.',
    ],
    avoidWhen: [
      { when: 'Spacing between siblings of a stack or row; the parent gap owns it.', instead: 'flex-column' },
      { when: 'Pushing actions to the far edge of a row; use justify-between on the row.', instead: 'flex-row' },
      { when: 'A visible divider between groups.', instead: 'separator' },
    ],
    states: ['phone', 'rtl'],
    ux: [
      'Spacers are a last resort; parent gap is the default for all spacing in Designer pages.',
      'Never stack several spacers to build a larger gap; pick the next size.',
    ],
    look: [
      'Sizes come from the 4px scale only (8, 16 or 32 px).',
      'A spacer has no background, border or content.',
    ],
    accessibility: [
      'The spacer is aria-hidden and never takes focus.',
    ],
    examples: {
      do: [
        'One h-8 spacer above the footer of a landing section that has no stack parent.',
      ],
      dont: [
        'Three spacers between every field of a form.',
      ],
    },
    evidence: ['material-components'],
  },
  {
    componentId: 'aspect-ratio',
    useWhen: [
      'Reserving a fixed-ratio frame (1/1, 4/3 or 16/9) for media, a map or a chart so the layout does not shift while it loads.',
    ],
    avoidWhen: [
      { when: 'A playable video or audio clip.', instead: 'media-players' },
      { when: 'Text or form content that should size to its content.', instead: 'wrapper' },
    ],
    states: ['loading', 'empty', 'phone'],
    ux: [
      'The frame keeps its ratio at every width, so images and embeds never cause layout shift.',
      'While the child loads the frame shows a skeleton, and a missing child shows a neutral placeholder, not a broken box.',
    ],
    look: [
      'Frame uses the 8px card radius and a slate-100 placeholder surface with overflow hidden.',
      'Use 16/9 for video and wide media, 4/3 for photos, 1/1 for avatars and product tiles.',
    ],
    accessibility: [
      'The frame adds no role; the media inside it carries the alt text or title.',
    ],
    examples: {
      do: [
        'Product tile images in a 1/1 frame so a card grid lines up before images load.',
      ],
      dont: [
        'An aspect-ratio frame around a form that cuts off its last field.',
      ],
    },
    evidence: ['material-components', 'wcag-22'],
  },
  {
    componentId: 'sticky',
    useWhen: [
      'Keeping one block in view inside its scroll host with a small top offset, such as a table of contents or a summary card beside a long form.',
    ],
    avoidWhen: [
      { when: 'A full-width bar of actions or summary at an edge.', instead: 'sticky-bar' },
      { when: 'A pane that is always pinned to the layout edge.', instead: 'dock-pane' },
    ],
    states: ['overflow', 'phone'],
    ux: [
      'Offset (0, 8, 16 or 24 px) clears any sticky header above it so the two never overlap.',
      'On phone sticky blocks are turned off when they would cover more than a quarter of the viewport.',
    ],
    look: [
      'The sticky host keeps its own neutral surface; no extra shadow appears when it sticks.',
      'Offsets come from the 4px scale only.',
    ],
    accessibility: [
      'A sticky block never hides the focused element underneath it (WCAG 2.2 focus not obscured).',
    ],
    examples: {
      do: [
        'Order summary card that stays in view beside a long checkout form on desktop.',
      ],
      dont: [
        'Three sticky blocks in one column that pile on top of each other when scrolling.',
      ],
    },
    evidence: ['wcag-22', 'material-components'],
  },
  {
    componentId: 'overlay',
    useWhen: [
      'An absolutely positioned layer over a base surface, such as a caption on an image or a badge in a corner of a media tile.',
    ],
    avoidWhen: [
      { when: 'Contextual content that opens on demand next to a trigger.', instead: 'popover-tooltip' },
      { when: 'A blocking task over the page.', instead: 'dialog' },
      { when: 'A count or dot on an avatar or icon.', instead: 'notification-badge' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Overlay content never covers the only interactive part of the base surface.',
      'Position uses logical insets (start-*, end-*) so corner placement mirrors in RTL.',
    ],
    look: [
      'Text over imagery sits on a neutral scrim (slate-900 at 60–70% opacity) so it stays readable.',
      'The overlay follows the base surface radius and adds no shadow of its own.',
    ],
    accessibility: [
      'Overlay text keeps at least 4.5:1 contrast against the scrim, not against the image.',
      'Overlay content appears after the base content in DOM order so it is read in context.',
    ],
    examples: {
      do: [
        'A landing hero image with a title and caption on a dark scrim at the bottom start corner.',
      ],
      dont: [
        'An overlay used as a homemade modal with no focus trap.',
      ],
    },
    evidence: ['wcag-22', 'material-components'],
  },
  {
    componentId: 'html-container',
    useWhen: [
      'A generic block (div) or a landmark element (main, aside) in a Designer page when no richer layout primitive fits.',
    ],
    avoidWhen: [
      { when: 'A themed section of the page with its own heading.', instead: 'html-section' },
      { when: 'A visible grouping surface with a border and title.', instead: 'surface-box' },
      { when: 'Page regions with header, aside and footer.', instead: 'component-layout' },
    ],
    states: ['phone', 'rtl'],
    ux: [
      'Use main once per page for the primary content and aside only for tangential content.',
      'A plain div container must not be used to fake buttons, links or lists.',
    ],
    look: [
      'No background, border or shadow by default; spacing uses the 4px scale with logical ps-/pe- classes.',
      'Width and height use the shared presets (w-full, max-w-3xl, h-64, h-full), never arbitrary values.',
    ],
    accessibility: [
      'Landmark tags (main, aside) are used only when the content really is that landmark, and there is one main per page.',
    ],
    examples: {
      do: [
        'Package page body wrapped once in a main container below the portal header.',
      ],
      dont: [
        'A div container with an onClick acting as a button.',
      ],
    },
    evidence: ['wcag-22', 'wai-aria-apg-patterns'],
  },
  {
    componentId: 'html-section',
    useWhen: [
      'A thematic section of a Designer page that has its own heading or label, such as "Recent orders" on a portal home.',
    ],
    avoidWhen: [
      { when: 'A wrapper used only for width or spacing.', instead: 'wrapper' },
      { when: 'Self-contained content that makes sense on its own, such as a news item.', instead: 'html-article' },
      { when: 'A visual card grouping inside a form.', instead: 'surface-box' },
    ],
    states: ['phone', 'rtl'],
    ux: [
      'Every section starts with a heading or carries an aria-label naming it.',
      'Sections are not nested more than two deep; deeper structure usually means a missing page split.',
    ],
    look: [
      'A section is unstyled by default; when it is shown as a card it uses a white neutral surface, 8px radius and slate-200 border.',
      'Spacing between sections comes from the parent stack gap, not from section margins.',
    ],
    accessibility: [
      'A section with an accessible name becomes a region landmark, so only label sections users would want to jump to.',
    ],
    examples: {
      do: [
        'Portal home with a section labelled by its h2 "Recent orders".',
      ],
      dont: [
        'Every div on the page converted to an unlabeled section.',
      ],
    },
    evidence: ['wcag-22', 'wai-aria-apg-patterns'],
  },
  {
    componentId: 'html-article',
    useWhen: [
      'Self-contained content that could stand alone, such as an announcement, a help article or a blog post in a portal.',
    ],
    avoidWhen: [
      { when: 'A themed part of a page that only makes sense in context.', instead: 'html-section' },
      { when: 'A record summary tile in a set of similar tiles.', instead: 'responsive-card-grid' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'The article has its own heading as its title, and its date and author sit in 12px meta under the title.',
      'Body text stays within a readable width of about 70 characters per line.',
    ],
    look: [
      'Title is 20px bold on its own page or 16px semibold inside a list; body is 14px regular.',
      'Articles stay neutral; no tinted backgrounds by category.',
    ],
    accessibility: [
      'The article is labelled by its heading with aria-labelledby when there are several articles on a page.',
    ],
    examples: {
      do: [
        'Portal news page listing each announcement as an article with title, date and summary.',
      ],
      dont: [
        'An article element around a dashboard chart.',
      ],
    },
    evidence: ['wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'html-figure',
    useWhen: [
      'An image, chart or diagram that has a caption explaining it, such as a screenshot in a help page.',
    ],
    avoidWhen: [
      { when: 'A decorative image with no caption.', instead: 'html-image' },
      { when: 'An interactive chart with an accessible data table.', instead: 'chart' },
    ],
    states: ['empty', 'phone', 'rtl'],
    ux: [
      'The caption explains what to notice, not just a file name.',
      'An empty caption is omitted entirely rather than rendering an empty figcaption.',
    ],
    look: [
      'Caption is 12px regular slate-500, 8px below the media and aligned to the start edge.',
      'Media inside a figure uses the 8px radius and keeps its aspect ratio.',
    ],
    accessibility: [
      'The figure uses figcaption so the caption is associated with the media; the image still has its own alt text.',
    ],
    examples: {
      do: [
        'Help article screenshot with the caption "The Publish button appears after you save."',
      ],
      dont: [
        'A figure with the caption "image1.png".',
      ],
    },
    evidence: ['wcag-22'],
  },
  {
    componentId: 'html-table-wrap',
    useWhen: [
      'A horizontal scroll host around a simple static HTML table in content, such as a pricing or comparison table in a help page.',
    ],
    avoidWhen: [
      { when: 'Record data with sorting, paging or selection.', instead: 'grid' },
      { when: 'A list page with create, edit and delete.', instead: 'crud-set' },
      { when: 'Term and detail pairs for one record.', instead: 'description-list' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Only the table scrolls sideways; the page body never gets a horizontal scrollbar.',
      'The first column stays readable while scrolling when it names the row.',
      'In RTL the scroll starts at the right edge where the table begins.',
    ],
    look: [
      'Wrapper uses a slate-200 border and the 8px panel radius; cells use 14px body text.',
      'The scroll host is neutral; header row uses slate-50, never the accent.',
    ],
    accessibility: [
      'The scroll host is focusable with tabindex="0" and an accessible name so keyboard users can scroll it.',
    ],
    examples: {
      do: [
        'A plan comparison table in a portal help page wrapped so it scrolls on phone.',
      ],
      dont: [
        'A list of 300 invoices as a raw HTML table in a table wrap.',
      ],
    },
    evidence: ['carbon-data-table', 'wcag-22'],
  },
  {
    componentId: 'html-form',
    useWhen: [
      'A native form host around Base Components fields in a Designer page so Enter submits and the browser handles autofill.',
    ],
    avoidWhen: [
      { when: 'Creating or editing a record that belongs to a list.', instead: 'crud-set' },
      { when: 'A record body with main fields and a side panel.', instead: 'edit-view' },
      { when: 'A long task split into dependent steps.', instead: 'wizard' },
    ],
    states: ['disabled', 'invalid', 'loading', 'error', 'phone'],
    ux: [
      'Submit validates every field, moves focus to the first invalid one and shows a summary error when the server rejects the form.',
      'While submitting the submit button shows a loading state and repeat submits are blocked.',
      'Every field inside is a Base Components field; no raw input, select or textarea elements.',
    ],
    look: [
      'The form adds no surface; fields stack with the standard form spacing and one primary submit button.',
      'Field groups inside use field-container with a neutral ink bar.',
    ],
    accessibility: [
      'The form has an accessible name when there is more than one form on the page.',
      'Errors are announced and linked to their fields, not shown by a red border alone.',
    ],
    examples: {
      do: [
        'Portal "Contact us" page with a native form, Enter to submit, and inline field errors.',
      ],
      dont: [
        'A Designer form that hand-builds a create dialog for a record already served by a CRUD Set.',
      ],
    },
    evidence: ['wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'html-list',
    useWhen: [
      'A short static list of text items in content, ordered for steps or unordered for bullet points.',
    ],
    avoidWhen: [
      { when: 'Records with fields, actions or paging.', instead: 'grid' },
      { when: 'Long lists of hundreds of rows.', instead: 'virtualized-list' },
      { when: 'Items the user reorders by dragging.', instead: 'sortable-list' },
    ],
    states: ['empty', 'overflow', 'rtl'],
    ux: [
      'Use an ordered list only when sequence matters, such as setup steps.',
      'An empty list renders nothing or a short empty message, never an empty bullet.',
    ],
    look: [
      'Items are 14px body with gap-1 or gap-2; markers are slate-400, never accent.',
      'Indentation uses logical ps- padding so markers sit on the start side in RTL.',
    ],
    accessibility: [
      'Uses real ul or ol and li elements so screen readers announce the item count.',
    ],
    examples: {
      do: [
        'Package install help with an ordered list of four setup steps.',
      ],
      dont: [
        'A bullet list of customers with an edit link on every line.',
      ],
    },
    evidence: ['wcag-22'],
  },
  {
    componentId: 'html-list-item',
    useWhen: [
      'One item inside an html-list, holding short text or a link.',
    ],
    avoidWhen: [
      { when: 'A standalone line of text outside a list.', instead: 'plain-text' },
      { when: 'A rich item with avatar, caption and actions.', instead: 'user-card' },
    ],
    states: ['overflow', 'rtl'],
    ux: [
      'A list item always lives inside an html-list parent; never place it alone.',
      'Item text is one idea, ideally one line; long text wraps under the text, not under the marker.',
    ],
    look: [
      'Text is 14px regular slate-700 and inherits the list spacing.',
      'No per-item background or border unless the whole list is styled the same way.',
    ],
    accessibility: [
      'Renders as li so it is counted in the parent list announcement.',
    ],
    examples: {
      do: [
        'A list item "Upload your logo" in a portal onboarding checklist.',
      ],
      dont: [
        'List items used as clickable cards with nested buttons.',
      ],
    },
    evidence: ['wcag-22'],
  },
  {
    componentId: 'html-link',
    useWhen: [
      'Inline navigation inside text to another page or resource, such as "See the pricing page" in a paragraph.',
    ],
    avoidWhen: [
      { when: 'An action that changes data, such as Save or Delete.', instead: 'buttons' },
      { when: 'A standalone call to action that should look like a button.', instead: 'link-button' },
      { when: 'A trail of the current location.', instead: 'breadcrumbs' },
    ],
    states: ['hover', 'focus', 'rtl'],
    ux: [
      'Link text names the destination ("pricing page"), never "Click here" or "Learn more" alone.',
      'Links inside an installed package use portal-relative ~/ targets and never point to /studio.',
      'Links opening a new tab (_blank) say so with an icon and text, and use rel="noopener".',
    ],
    look: [
      'Link color is the accent ink (--app-accent-700) with an underline, so it is not shown by color alone.',
      'Inline links inherit the surrounding text size; no bold or size change.',
    ],
    accessibility: [
      'Uses a real a element with an href so it is focusable and announced as a link.',
      'Link text keeps 4.5:1 contrast and the underline or another non-color cue is always present.',
    ],
    examples: {
      do: [
        'Package page paragraph with "read the return policy" linking to ~/policies/returns.',
      ],
      dont: [
        'A link labelled "here" that triggers a delete.',
        'A package page link to /studio/data-studio.',
      ],
    },
    evidence: ['wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'html-image',
    useWhen: [
      'A static image in content, such as a product photo, illustration or screenshot, with alt text and a fallback source.',
    ],
    avoidWhen: [
      { when: 'An image with a caption that explains it.', instead: 'html-figure' },
      { when: 'A person or organization picture.', instead: 'avatar' },
      { when: 'An image the user uploads or replaces.', instead: 'file-media-input' },
      { when: 'A sliding set of images.', instead: 'carousel' },
    ],
    states: ['loading', 'error', 'phone', 'rtl'],
    ux: [
      'A broken source swaps to the fallback image instead of showing the browser broken-image icon.',
      'Images below the fold load lazily, and the host reserves space with a ratio so the page does not jump.',
      'Object fit is cover for photos in fixed frames and contain for logos and screenshots.',
    ],
    look: [
      'Images use the 8px card radius in content and rounded-full only for avatars.',
      'No borders or shadows on photos; screenshots may get a slate-200 border.',
    ],
    accessibility: [
      'Every meaningful image has alt text describing its content; decorative images use alt="".',
      'Images of text are avoided; if used, the alt text repeats the text.',
    ],
    examples: {
      do: [
        'Product page photo with alt "Blue ceramic mug, side view", cover fit, and a placeholder fallback.',
      ],
      dont: [
        'An image with alt "image" or the file name.',
      ],
    },
    evidence: ['wcag-22', 'mdn-save-data'],
  },
  {
    componentId: 'html-iframe',
    useWhen: [
      'Embedding trusted third-party content that has no Base Component, such as a booking widget or an external map embed.',
    ],
    avoidWhen: [
      { when: 'A map of records with markers and selection.', instead: 'map' },
      { when: 'Showing a PDF or office document.', instead: 'document-viewer' },
      { when: 'Video or audio playback.', instead: 'media-players' },
    ],
    states: ['loading', 'error', 'phone'],
    ux: [
      'Only trusted https sources are embedded, with a sandbox attribute that grants the minimum permissions.',
      'Frames load lazily by default and show a skeleton until loaded, with an error message and an "Open in new tab" link if they fail.',
      'On phone the frame is full width and its height fits the content type instead of a tiny fixed box.',
    ],
    look: [
      'Frame uses a slate-200 border, the 8px radius and a slate-50 placeholder while loading.',
      'Width is 100% by default; heights use the presets 240, 360 or 480 px.',
    ],
    accessibility: [
      'Every iframe has a title that names its content ("Store location map").',
      'Fullscreen is allowed only for media or maps where it helps the user.',
    ],
    examples: {
      do: [
        'Portal contact page embedding a store location map with title "Store location map" and lazy loading.',
      ],
      dont: [
        'An iframe that embeds another Studio page inside a package page.',
      ],
    },
    evidence: ['wcag-22', 'mdn-save-data'],
  },
  {
    componentId: 'repeater',
    useWhen: [
      'Rendering the same child template once per item of a dataset path in a Designer page, such as product tiles or FAQ entries.',
    ],
    avoidWhen: [
      { when: 'Comparable records with columns, sort and paging.', instead: 'grid' },
      { when: 'More than about 100 items rendered at once.', instead: 'virtualized-list' },
      { when: 'Cards that need responsive column reflow; put the repeater inside the card grid instead of replacing it.', instead: 'responsive-card-grid' },
    ],
    states: ['loading', 'empty', 'error', 'overflow'],
    ux: [
      'The repeater always has a loading, an empty and an error state; an empty dataset shows SectionEmptyState with the next action.',
      'Item and index aliases are short and descriptive (product, index) so bindings read clearly in the Designer.',
      'Each repeated item has a stable key from the data id, never the index alone.',
    ],
    look: [
      'The repeater itself has no surface; layout and spacing come from its parent row, stack or grid.',
      'Repeated items share one look; no alternating tints or per-item hues.',
    ],
    accessibility: [
      'When items form a list the parent renders list semantics, so screen readers announce the item count.',
    ],
    examples: {
      do: [
        'Portal catalog page repeating a product card over products inside a responsive card grid.',
      ],
      dont: [
        'A repeater rendering 2,000 order rows as cards with no paging.',
      ],
    },
    evidence: ['nngroup-cards', 'carbon-data-table'],
  },
  {
    componentId: 'visibility-container',
    useWhen: [
      'Showing or hiding a block of a Designer page when a store condition holds, such as an extra panel only for one order status.',
    ],
    avoidWhen: [
      { when: 'Content the user chooses to expand or collapse.', instead: 'accordion-disclosure' },
      { when: 'Hiding data the user is not allowed to see; access must be enforced on the server.', instead: 'crud-set' },
      { when: 'Switching between peer views of the same object.', instead: 'tabs' },
    ],
    states: ['loading', 'empty'],
    ux: [
      'Conditions are simple, readable expressions on the store; complex logic belongs in a named store value.',
      'Showing a block must not shift the control the user is interacting with; reserve space or place it after.',
      'Visibility is never a security boundary; hidden data is still not sent unless the server allows it.',
    ],
    look: [
      'The container adds no surface or spacing; hidden content takes no space.',
      'Appearing content may use a short fade, respecting reduced motion.',
    ],
    accessibility: [
      'Content that appears in response to user input is announced or placed right after the control that changed it.',
    ],
    examples: {
      do: [
        'Order page shows the "Return details" panel only when status is returned.',
      ],
      dont: [
        'Hiding the salary column for non-managers with a visibility condition while the API still returns it.',
      ],
    },
    evidence: ['wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'pagination',
    useWhen: [
      'Moving between pages of a long list or card set in a Designer page where the total is known.',
    ],
    avoidWhen: [
      { when: 'A records list that already has grid paging built in.', instead: 'grid' },
      { when: 'Linear steps of a task.', instead: 'stepper' },
      { when: 'A long continuous feed where scrolling is expected.', instead: 'virtualized-list' },
    ],
    states: ['hover', 'focus', 'disabled', 'loading', 'phone', 'rtl'],
    ux: [
      'Shows the current page and total ("Page 2 of 10"), with Previous disabled on the first page and Next disabled on the last.',
      'Changing page keeps filters and sort, moves focus to the top of the result list and updates the URL.',
      'On phone it collapses to Previous, current of total, and Next without page numbers.',
      'In RTL the Previous and Next arrows mirror so "Next" points toward the reading direction.',
    ],
    look: [
      'Buttons are utility intent; only the current page uses the accent as the active state.',
      'Text is 14px at md size and 12px at sm, matching the grid footer.',
    ],
    accessibility: [
      'Wrapped in nav with aria-label="Pagination", and the current page has aria-current="page".',
      'Arrow-only buttons have accessible names ("Next page") and targets of at least 24×24 px.',
    ],
    examples: {
      do: [
        'Portal catalog showing "Page 2 of 8" with Previous and Next under a card grid.',
      ],
      dont: [
        'A second pagination bar under a grid that already pages itself.',
      ],
    },
    evidence: ['carbon-data-table', 'material-components', 'wcag-target-size'],
  },
  {
    componentId: 'typography-lead',
    useWhen: [
      'One introductory paragraph under a page or section title that sets up what follows, at 16px regular.',
    ],
    avoidWhen: [
      { when: 'Regular body copy and descriptions.', instead: 'plain-text' },
      { when: 'A title for the section.', instead: 'heading' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'At most one lead paragraph per section, two or three sentences, directly under its heading.',
      'Text comes from a translation key and is written as plain language, not marketing filler.',
    ],
    look: [
      'Lead text is 16px weight 400 in slate-700, the subtitle size without the subtitle weight.',
      'Line length stays within about 70 characters, so wrap it in a readable-width wrapper.',
    ],
    accessibility: [
      'Lead text keeps 4.5:1 contrast and is a normal paragraph, not a heading.',
    ],
    examples: {
      do: [
        'Package landing section: h2 "Track every order" then one 16px lead sentence explaining the benefit.',
      ],
      dont: [
        'Three stacked lead paragraphs in different gray tones under one title.',
      ],
    },
    evidence: ['material-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'field-container',
    useWhen: [
      'Grouping related fields under one legend in a form, such as "Billing address", rendered as a fieldset.',
    ],
    avoidWhen: [
      { when: 'Grouping non-form content in a visible box.', instead: 'surface-box' },
      { when: 'A record form served by CRUD Set dialogs.', instead: 'edit-view' },
      { when: 'Groups the user can collapse to save space.', instead: 'accordion-disclosure' },
    ],
    states: ['disabled', 'read-only', 'invalid', 'phone', 'rtl'],
    ux: [
      'The legend names the group in sentence case; it never repeats the first field label.',
      'Disabling the container disables every field inside it at once.',
      'A group-level error (for example "Choose at least one channel") shows under the legend.',
    ],
    look: [
      'Group headers use the neutral slate ink bar; the category color, if any, goes on an icon, never on the bar.',
      'The legend uses the eyebrow role (12px semibold uppercase) or the 16px subtitle, never a field label size.',
      'The container is neutral with no tinted fill; fields keep their standard spacing inside.',
    ],
    accessibility: [
      'Renders fieldset and legend so screen readers announce the group name with each field.',
    ],
    examples: {
      do: [
        'Checkout form with a "Shipping address" field container holding street, city and postcode.',
      ],
      dont: [
        'Each field container with a different colored ink bar per category.',
      ],
    },
    evidence: ['wcag-22', 'fluent-components'],
  },
  {
    componentId: 'link-button',
    useWhen: [
      'A navigation call to action that should look like a button, such as "Browse products" on a landing section.',
    ],
    avoidWhen: [
      { when: 'An action that changes data or opens a dialog.', instead: 'buttons' },
      { when: 'A link inside a sentence.', instead: 'html-link' },
    ],
    states: ['hover', 'focus', 'pressed', 'phone', 'rtl'],
    ux: [
      'Label is a verb plus destination ("Browse products"), never "Click here".',
      'In installed packages the href is a portal-relative ~/ path and never /studio.',
      'Opening a new tab is rare and is marked with an external-link icon.',
    ],
    look: [
      'Uses AppButton chrome and intents; at most one filled primary link-button per section, others secondary.',
      'Radius is the 6px control radius and weight is 600; the living sample font-medium (500) must not be copied.',
    ],
    accessibility: [
      'Renders as an a element with href so it announces as a link and works with middle-click.',
      'Target is at least 24×24 px and the focus ring uses the accent.',
    ],
    examples: {
      do: [
        'Portal home hero with a primary "Browse products" link-button to ~/catalog.',
      ],
      dont: [
        'A link-button labelled "Delete" that calls an API.',
      ],
    },
    evidence: ['nngroup-heuristics', 'wcag-target-size', 'material-components'],
  },
  {
    componentId: 'filter-bar',
    useWhen: [
      'A cluster of filters above a dashboard that writes to the page store so every chart and KPI on the page updates together.',
    ],
    avoidWhen: [
      { when: 'Filtering one records list with its own toolbar.', instead: 'toolbar' },
      { when: 'A single free-text query.', instead: 'search' },
      { when: 'Building complex conditions with and/or groups.', instead: 'where-builder' },
    ],
    states: ['focus', 'disabled', 'loading', 'empty', 'phone', 'rtl'],
    ux: [
      'Filters apply immediately and show their active values; a "Reset filters" action appears only when something is set.',
      'Keep the bar to about five filters; more go into a "More filters" drawer.',
      'Choose each filter control from the decision table: date range for periods, select or combobox by option count.',
      'On phone the bar collapses into one "Filters" button with an active count.',
    ],
    look: [
      'The bar is a neutral row with gap-2 or gap-3 and no tinted background.',
      'Active filters show with the accent only on their selected state, never on the whole bar.',
    ],
    accessibility: [
      'Every filter has a visible or accessible label; the bar is a group with a name such as "Dashboard filters".',
      'Result updates are announced politely so screen reader users know the dashboard changed.',
    ],
    examples: {
      do: [
        'Sales dashboard with period, region and channel filters that update every chart.',
      ],
      dont: [
        'A filter bar with twelve dropdowns in two rows above a single grid.',
      ],
    },
    evidence: ['carbon-components', 'nngroup-heuristics', 'wcag-22'],
  },
  {
    componentId: 'dashboard-canvas',
    useWhen: [
      'A grid of dashboard widgets (KPIs, charts, lists) that the user may rearrange and resize when personalization is on.',
    ],
    avoidWhen: [
      { when: 'A fixed set of equal cards with no personalization.', instead: 'responsive-card-grid' },
      { when: 'A free-form drawing or diagram surface.', instead: 'mermaid-diagram' },
    ],
    states: ['focus', 'loading', 'empty', 'error', 'phone', 'rtl'],
    ux: [
      'Each widget loads and fails on its own with its own skeleton and error, so one slow query does not blank the dashboard.',
      'Rearranging is saved per user and there is a "Reset layout" action to return to the default.',
      'Dragging is never the only way to move a widget; a widget menu offers move and resize steps.',
      'On phone widgets stack in one column in layout order and dragging is turned off.',
    ],
    look: [
      'Widgets are neutral white cards with the 8px radius and SHADOW_RAISED; no tinted widget backgrounds.',
      'Widget titles are 16px semibold and values follow the type ramp; the canvas gap is gap-3 or gap-4.',
    ],
    accessibility: [
      'Each widget is a region labelled by its title so users can jump between widgets.',
      'Move and resize controls are keyboard operable with visible focus.',
    ],
    examples: {
      do: [
        'Package home dashboard where a manager drags the revenue chart above the KPI row and it is remembered.',
      ],
      dont: [
        'A dashboard where each widget card has a different colored background.',
      ],
    },
    evidence: ['wcag-22', 'nngroup-cards', 'carbon-components'],
  },
  {
    componentId: 'tree-view',
    useWhen: [
      'Browsing or selecting nodes in a hierarchy such as an org chart, folder structure or category tree.',
    ],
    avoidWhen: [
      { when: 'Hierarchical rows that also need columns.', instead: 'treegrid' },
      { when: 'Picking one value from a hierarchy inside a form.', instead: 'tree-select' },
      { when: 'Route navigation of the app.', instead: 'sidebar-menu' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'loading', 'empty', 'overflow', 'rtl'],
    ux: [
      'Arrow keys follow the tree pattern: Up and Down move, Right expands or enters, Left collapses or goes to the parent, mirrored in RTL.',
      'Selection mode is explicit: none for browse, single for choose one, checkbox for many with parent partial state.',
      'Large trees load children lazily on expand with a row-level loading state.',
      'An empty tree shows the empty message with the next action, not a blank box.',
    ],
    look: [
      'Rows are 14px with a 16px indent step per level applied with logical ps- padding.',
      'Selected row uses a light accent wash and accent text; other rows stay neutral, and icons are slate unless they are a category.',
      'Expand chevrons are 14px slate icons that rotate, mirrored in RTL.',
    ],
    accessibility: [
      'Uses role="tree", role="treeitem" and aria-expanded, aria-selected and aria-level on items.',
      'Only one node is in the tab order at a time (roving tabindex).',
    ],
    examples: {
      do: [
        'Package settings page browsing the department tree with single selection and lazy children.',
      ],
      dont: [
        'A tree view with four columns of data per node.',
      ],
    },
    evidence: ['wai-aria-apg-tree-view', 'fluent-tree', 'react-aria'],
  },
  {
    componentId: 'tree-select',
    useWhen: [
      'Choosing one or several values from hierarchical options in a form, such as a department or a product category: UiTreeSelect.',
    ],
    avoidWhen: [
      { when: 'Hierarchical options flattened into a plain select with indented labels; use a tree select, not a flattened select.' },
      { when: 'Flat options with no hierarchy.', instead: 'selection-fields' },
      { when: 'A large tree where users know the name and want to type it.', instead: 'tree-combobox' },
      { when: 'Strictly level-by-level choices such as country, then province, then city.', instead: 'cascader' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'read-only', 'invalid', 'loading', 'empty', 'phone', 'rtl'],
    ux: [
      'The closed field shows the selected node with its path when names repeat ("Sales / East").',
      'Opening shows the tree with the selected node expanded and in view; the tree keyboard pattern applies inside.',
      'Multiple mode shows selected values as chips in the field with a clear-all action.',
      'On phone the tree opens in a full-height sheet instead of a small dropdown.',
    ],
    look: [
      'The field uses the standard field size, 6px control radius, 14px label and 14px semibold value.',
      'The dropdown is a floating panel with the 8px radius and SHADOW_FLOATING; selected nodes use the accent check.',
    ],
    accessibility: [
      'The field has a visible label and announces the selected value; the popup is a tree with labelled items.',
      'Errors are linked to the field and shown in text, not only with a red border.',
    ],
    examples: {
      do: [
        'Create employee dialog with a "Department" tree select over the org tree.',
      ],
      dont: [
        'A plain select listing "— Sales", "—— East", "—— West" as a flattened tree.',
      ],
    },
    evidence: ['wai-aria-apg-tree-view', 'react-aria-combobox', 'fluent-tree', 'wcag-22'],
  },
  {
    componentId: 'cascader',
    useWhen: [
      'Choosing a value through fixed levels where each choice narrows the next, such as region, then province, then city.',
    ],
    avoidWhen: [
      { when: 'A hierarchy of uneven depth where any node may be the answer.', instead: 'tree-select' },
      { when: 'Users who know the name and want to type it.', instead: 'tree-combobox' },
      { when: 'Flat options with no hierarchy.', instead: 'selection-fields' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'invalid', 'loading', 'empty', 'phone', 'rtl'],
    ux: [
      'Each level opens in a column beside the previous one; the field shows the full path once a leaf is chosen.',
      'Columns open toward the reading direction, so in RTL they cascade to the left.',
      'On phone the levels are shown one at a time with a back step instead of side-by-side columns.',
      'Keep cascaders to three or four levels; deeper hierarchies belong in a tree select.',
    ],
    look: [
      'The field matches other form fields: 6px control radius, 14px label, 14px semibold value.',
      'Columns are neutral with a slate-200 divider; the active path uses a light accent wash.',
    ],
    accessibility: [
      'The field has a visible label, and each column is a labelled list that arrow keys move through.',
    ],
    examples: {
      do: [
        'Portal address form with a region, province and city cascader.',
      ],
      dont: [
        'A seven-level cascader for an org chart.',
      ],
    },
    evidence: ['wai-aria-apg-patterns', 'fluent-components', 'wcag-22'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
