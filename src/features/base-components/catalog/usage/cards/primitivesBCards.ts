import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/**
 * Usage cards — Primitives B (pickers, data display, grid cells, filter chrome, overlays, specialty inputs).
 */
export const PRIMITIVES_B_USAGE_CARDS = [
  {
    componentId: 'tree-combobox',
    useWhen: [
      'Pick one node from a deep or large hierarchy (org units, regions, category trees) where typing part of the name is faster than expanding branches.',
      'A hierarchical field with more than ~30 nodes where the user usually knows the name but not the path.',
    ],
    avoidWhen: [
      { when: 'A shallow hierarchy (two levels, under ~30 nodes) that the user browses rather than searches.', instead: 'tree-select' },
      { when: 'Strict level-by-level drill-down where each level narrows the next (country, province, city).', instead: 'cascader' },
      { when: 'A flat list with no parent–child meaning — use a searchable combobox.', instead: 'selection-fields' },
    ],
    states: ['focus', 'selected', 'disabled', 'read-only', 'invalid', 'loading', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Typing filters the tree and keeps every match visible with its ancestors, so the user sees where the match lives.',
      'Arrow keys move through visible nodes, Right/Left expand and collapse (mirrored in RTL), Enter selects, Escape closes and restores the previous value.',
      'The closed field shows the selected node name, with the full path available as a tooltip or helper line when names repeat across branches.',
      'No matches shows a one-line empty message naming the search term, never an empty popover.',
    ],
    look: [
      'Field chrome matches every other form field: 14px label, 14px semibold value, control radius (rounded-md), accent only on the focus border.',
      'Tree rows indent 16px per level using logical padding (ps-*) so indentation flips in RTL; the selected row uses the accent wash, not a filled block.',
    ],
    accessibility: [
      'The input has role combobox with a visible label and aria-expanded; the popup uses tree semantics with aria-level on each node.',
      'Matched text is not marked by color alone — use bold weight for the matched substring.',
    ],
    examples: {
      do: ['User editor → "Department" picks from a 200-node org tree by typing "Finance".'],
      dont: ['A tree combobox for a 6-item flat status list.'],
    },
    evidence: ['react-aria-combobox', 'wai-aria-apg-tree-view', 'fluent-tree'],
  },
  {
    componentId: 'timeline',
    useWhen: [
      'A read-only, chronological list of dated events for one subject (project milestones, order history) where order and dates matter more than duration.',
      'A summary of 3–20 events a user scans top to bottom.',
    ],
    avoidWhen: [
      { when: 'The audit history of a record (who changed what, change reasons) — use the record events timeline.', instead: 'record-subject-timeline' },
      { when: 'Tasks with start and end dates whose overlap or duration matters.', instead: 'gantt' },
      { when: 'Hundreds of events that need sorting, filtering or paging.', instead: 'grid' },
    ],
    states: ['loading', 'empty', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'Order events newest-first for activity and oldest-first for plans, and keep that order on every page of the product.',
      'Each event shows title, date and optional one-line description; long descriptions clamp with an explicit "Show more".',
      'Empty shows the next action ("No milestones yet — add one") instead of a bare rail.',
      'On phone the rail stays on the start edge and text takes the full remaining width.',
    ],
    look: [
      'Title 16px semibold, event titles 14px semibold, dates 12px slate-500; the rail and dots are neutral slate.',
      'Status hues (Tier 3) may color a dot only when the event is a status; the rail never uses accent.',
    ],
    accessibility: [
      'Render as an ordered list with dates in time elements so screen readers announce order and date.',
      'A dot color that means status has a text label or icon too.',
    ],
    examples: {
      do: ['Package portal project page → "Milestones" timeline of 6 dated events.'],
      dont: ['A timeline that replaces the record Timeline tab for edit history.'],
    },
    evidence: ['carbon-components', 'material-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'gantt',
    useWhen: [
      'Plan or review tasks with start and end dates where duration, overlap, dependencies or milestones must be seen on a time axis.',
      'Project or schedule pages that need day, week or month zoom and optional drag-to-reschedule.',
    ],
    avoidWhen: [
      { when: 'Events that are points in time with no duration.', instead: 'timeline' },
      { when: 'Tasks grouped by status rather than by date.', instead: 'kanban' },
      { when: 'Phone-first pages: a gantt is unreadable below tablet width, so offer a list instead.', instead: 'grid' },
    ],
    states: ['hover', 'focus', 'selected', 'read-only', 'loading', 'empty', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'Dragging a bar changes dates only when allowTaskDrag is on and the user can edit; show the new dates while dragging and save or undo with a toast.',
      'Every bar is reachable without a pointer: selecting it opens the task editor where dates can be typed.',
      'The time axis scrolls horizontally inside the widget; the task name column stays pinned at the start edge.',
      'In RTL the time axis runs right to left, and dependency arrows follow it.',
    ],
    look: [
      'Bars are neutral slate with Tier 2 hues only when the hue is a category, and today is a thin accent line, not a filled column.',
      'Task names 14px, axis labels 12px slate-500, bars use the badge radius (rounded-sm).',
    ],
    accessibility: [
      'Each bar has an accessible name with task title and start–end dates.',
      'Dependencies and milestones are also listed in the task details, not only drawn as arrows.',
    ],
    examples: {
      do: ['Project package page → week-view schedule with milestone "Launch" and two dependencies.'],
      dont: ['A gantt of support tickets that have no end dates.'],
    },
    evidence: ['carbon-components', 'wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'stepper',
    useWhen: [
      'Show progress through a fixed, ordered set of 3–7 steps (Account, Profile, Review) inside a wizard or onboarding flow.',
      'A read-only indicator of which stage a multi-stage record is in, when the stages are strictly sequential.',
    ],
    avoidWhen: [
      { when: 'The whole multi-step task with step navigation and validation — use the wizard shell, which includes its own stepper.', instead: 'wizard' },
      { when: 'Peer sections the user can visit in any order.', instead: 'tabs' },
      { when: 'A percentage or loading progress without named steps.', instead: 'progress' },
    ],
    states: ['focus', 'selected', 'disabled', 'invalid', 'phone', 'rtl'],
    ux: [
      'Step labels are short nouns in sentence case; never more than 7 steps.',
      'Completed steps may be clickable to go back; future steps are not clickable until the current step is valid.',
      'A step with errors shows an error marker so the user knows where to return.',
      'On phone show "Step 2 of 4 · Profile" instead of the full horizontal row.',
    ],
    look: [
      'The current step uses the accent (Tier 1 active state); completed steps show a check in neutral or accent ink, future steps stay slate.',
      'Step labels 12–14px; connectors are 1px neutral lines, not colored bars.',
    ],
    accessibility: [
      'The current step carries aria-current="step" and the list is an ordered list.',
      'Completed, current and error are shown with icon or text, not color alone.',
    ],
    examples: {
      do: ['Create portal wizard → stepper "Basics · Theme · Review" with step 2 current.'],
      dont: ['A stepper used as tab navigation between unrelated settings pages.'],
    },
    evidence: ['material-components', 'carbon-components', 'wcag-22'],
  },
  {
    componentId: 'carousel',
    useWhen: [
      'Marketing or landing content in a portal where a few (≤ 5) equal-weight slides such as testimonials or showcase images share one area.',
      'An image gallery where the user deliberately pages through pictures one at a time.',
    ],
    avoidWhen: [
      { when: 'Any important information or action: users rarely see slides after the first, so put it on the page directly.', instead: 'responsive-card-grid' },
      { when: 'Studio admin pages and work surfaces, where content must be scannable at once.', instead: 'responsive-card-grid' },
      { when: 'Navigating peer views of one object.', instead: 'tabs' },
    ],
    states: ['hover', 'focus', 'loading', 'empty', 'phone', 'rtl'],
    ux: [
      'Do not auto-advance; if a portal theme requires it, pause on hover and focus and show a visible pause button.',
      'Show previous / next buttons and a position indicator ("2 of 5"), and support swipe on touch.',
      'Arrow keys follow reading direction, so in RTL the next slide is to the left.',
      'Keep the slide count low (≤ 5) because engagement drops sharply after the first slide.',
    ],
    look: [
      'Slides sit on a neutral card (rounded-lg, SHADOW_RAISED at most); quote text 14–16px, names 14px semibold.',
      'Dot indicators are slate with the active dot in accent; no decorative gradients behind slides by default.',
    ],
    accessibility: [
      'The region has aria-roledescription "carousel" and a label; each slide is labeled "n of total".',
      'Moving or auto-playing content can be paused (WCAG 2.2.2), and controls are at least 24×24 px.',
    ],
    examples: {
      do: ['Portal landing page → 3 customer testimonials with prev / next buttons and no autoplay.'],
      dont: ['A Studio dashboard hiding KPI tiles in an auto-rotating carousel.'],
    },
    evidence: ['nngroup-heuristics', 'wcag-animation-interactions', 'wcag-target-size'],
  },
  {
    componentId: 'segmented-control',
    useWhen: [
      '2–4 short peer modes or views of the same content (Day / Week / Month, List / Board), switched in place.',
      'A compact exclusive choice in a toolbar where every option label is one or two words.',
    ],
    avoidWhen: [
      { when: 'Navigation between different pages or routes.', instead: 'tabs' },
      { when: 'More than 4 options or long labels.', instead: 'choice-fields' },
      { when: 'Form choices saved with the form that need labels or descriptions.', instead: 'choice-fields' },
      { when: 'More than ~7 options or options that come from the server.', instead: 'selection-fields' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'phone', 'rtl'],
    ux: [
      'Exactly one segment is always selected; switching applies immediately to the content below with no Save.',
      'Arrow keys move between segments, and segment order flips in RTL.',
      'Labels are one or two words in sentence case; icon-only segments need a tooltip and an accessible name.',
      'Remember the chosen mode per page when it is a view preference (e.g. List / Board).',
    ],
    look: [
      'Control radius (rounded-md), 14px labels; the selected segment uses the accent "on" state and the others stay neutral slate.',
      'At most one segmented control per toolbar, and it never counts as the one colored action.',
    ],
    accessibility: [
      'Exposed as a radio group (or tablist when it switches panels) with an accessible group name.',
      'The selected segment is shown by a raised fill or border, not by color alone; targets are at least 24×24 px.',
    ],
    examples: {
      do: ['Kanban package page → "List / Board" segmented control in the toolbar.'],
      dont: ['A 6-segment control whose segments open different Studio pages.'],
    },
    evidence: ['fluent-components', 'apple-hig-components', 'wai-aria-apg-patterns'],
  },
  {
    componentId: 'description-list',
    useWhen: [
      'Read-only term / detail pairs that describe one object (status, owner, created on) in a detail view or inspector.',
      'A compact summary of 3–15 labeled values where labels are short and values are text.',
    ],
    avoidWhen: [
      { when: 'Values the user edits in place.', instead: 'edit-view' },
      { when: 'Many records compared by the same columns.', instead: 'grid' },
      { when: 'A read-only side panel beside a list or editor — use the inspector rail, which uses description rows inside.', instead: 'dock-pane' },
    ],
    states: ['loading', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Order rows by importance, with identity first (name, code) and audit fields (created, updated) last.',
      'A missing value shows an explicit "Not set", never a blank cell or a lone dash.',
      'Long values wrap; identifiers can be copied.',
      'On phone the term stacks above the value.',
    ],
    look: [
      'Terms 14px regular slate-500, values 14px semibold slate-900, identifiers font-mono 12px.',
      'Rows sit on a neutral surface with 8px vertical rhythm and optional 1px slate dividers; no colored backgrounds.',
    ],
    accessibility: [
      'Use dl / dt / dd semantics so each value is announced with its term.',
      'A status value uses a status badge with text, not color alone.',
    ],
    examples: {
      do: ['Order detail → "Details" list with Number, Customer, Status badge and Created on.'],
      dont: ['A description list with editable inputs inside the dd cells.'],
    },
    evidence: ['carbon-components', 'fluent-components', 'wcag-22'],
  },
  {
    componentId: 'stat-trend',
    useWhen: [
      'A single KPI with its value and change versus a prior period (Revenue $48.2k, +12%) on a dashboard or overview.',
      'A row of 2–6 headline numbers above a detail list or chart.',
    ],
    avoidWhen: [
      { when: 'A trend whose shape over time matters more than the latest value.', instead: 'chart' },
      { when: 'Progress toward a target or completion.', instead: 'progress' },
      { when: 'More than ~6 numbers that the user compares across categories.', instead: 'grid' },
    ],
    states: ['loading', 'empty', 'error', 'phone', 'rtl'],
    ux: [
      'The label names the metric and period ("Revenue, last 30 days"); the trend states what it compares against.',
      'Whether "up" is good depends on the metric, so set the tone by meaning (rising cost is a warning), not by direction.',
      'Loading shows a skeleton of the value; an unavailable metric says so instead of showing 0.',
    ],
    look: [
      'Value 20px bold, label 12px slate-500, trend 12px semibold with an arrow icon; the tile body stays neutral white.',
      'Trend color uses Tier 3 status hues (emerald / red / amber) on the text and icon only, never the tile background or accent.',
    ],
    accessibility: [
      'The trend direction is in text or an icon with an accessible name, not color alone.',
      'Number formatting follows the active culture, including Persian digits where the culture uses them.',
    ],
    examples: {
      do: ['Messaging dashboard → "Messages sent, 7 days" 12.4k with "+8% vs last week".'],
      dont: ['A KPI tile filled solid green because the trend is up.'],
    },
    evidence: ['carbon-components', 'material-components', 'wcag-22'],
  },
  {
    componentId: 'split-media',
    useWhen: [
      'A portal or landing section that pairs an image, video, audio or Lottie animation with a heading and copy side by side.',
      'Feature explanations on public package pages where the media supports the text.',
    ],
    avoidWhen: [
      { when: 'Studio work surfaces, where marketing-style sections add noise.', instead: 'surface-box' },
      { when: 'A plain two-column form or layout with no media.', instead: 'grid-2' },
      { when: 'A gallery of several images.', instead: 'carousel' },
    ],
    states: ['loading', 'error', 'phone', 'rtl'],
    ux: [
      'Media side is start or end in logical terms so it mirrors in RTL automatically.',
      'On phone the media stacks above the copy at full width.',
      'Video and audio never autoplay with sound; a missing media source shows a neutral placeholder, not a broken frame.',
    ],
    look: [
      'Heading 20px bold, body 14px; media uses card radius (rounded-lg) with no heavy shadow.',
      'Section background stays neutral; accent appears only on the section call-to-action button.',
    ],
    accessibility: [
      'Images have meaningful alt text (or empty alt when decorative); video has captions and visible controls.',
      'Animations respect reduced-motion preferences.',
    ],
    examples: {
      do: ['Portal home → product screenshot on the end side with "Track every request" copy.'],
      dont: ['A split-media hero at the top of a Studio settings page.'],
    },
    evidence: ['material-components', 'wcag-animation-interactions', 'wcag-22'],
  },
  {
    componentId: 'rating',
    useWhen: [
      'Collect or show a satisfaction score on a 3-, 5- or 10-point scale (feedback forms, review summaries).',
    ],
    avoidWhen: [
      { when: 'A numeric value that is not a quality judgment (quantity, priority).', instead: 'text-fields' },
      { when: 'A few labeled levels such as Low / Medium / High.', instead: 'choice-fields' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'read-only', 'invalid', 'rtl'],
    ux: [
      'Show the current score as text too ("4 of 5"); hovering previews but only clicking commits.',
      'Arrow keys change the value by one, and the fill direction mirrors in RTL.',
      'Read-only ratings are not focusable controls; they render as an image of stars plus text.',
    ],
    look: [
      'Filled stars use amber as a small-area Tier 2 accent; empty stars are slate outlines; icon size 16px.',
      'Label 14px like any form field, with 2px label-to-control gap.',
    ],
    accessibility: [
      'Exposed as a radio group or slider with a label and the value announced ("4 stars of 5").',
      'Each star target is at least 24×24 px.',
    ],
    examples: {
      do: ['Support portal → "Rate this answer" 5-star rating after a ticket closes.'],
      dont: ['A rating control used to set ticket priority.'],
    },
    evidence: ['wai-aria-apg-patterns', 'wcag-target-size', 'material-components'],
  },
  {
    componentId: 'notification-badge',
    useWhen: [
      'A small count or dot over an avatar or icon that signals unread or pending items (notifications bell, inbox avatar).',
    ],
    avoidWhen: [
      { when: 'A standalone status or category label.', instead: 'chip' },
      { when: 'A count inside a grid cell that opens a related list.', instead: 'grid-count-badge-button' },
    ],
    states: ['default', 'empty', 'overflow', 'rtl'],
    ux: [
      'Hide the badge when the count is 0; show "99+" when the count exceeds 99.',
      'Use the dot variant when the exact number does not matter.',
      'Clearing the underlying items clears the badge without a reload.',
    ],
    look: [
      'Badge text 12px semibold on a full-radius pill; danger red only for items that need action, neutral otherwise.',
      'Placement top-end by default so it mirrors in RTL; it never covers the avatar initials.',
    ],
    accessibility: [
      'The host control includes the count in its accessible name ("Notifications, 3 unread"); the badge itself is aria-hidden.',
    ],
    examples: {
      do: ['Shell header → bell icon with "3" danger badge for unread approvals.'],
      dont: ['A red badge showing "0".'],
    },
    evidence: ['material-components', 'fluent-components', 'wcag-22'],
  },
  {
    componentId: 'calendar-grid',
    useWhen: [
      'An always-visible month grid for picking one date when the calendar itself is the main content (booking, availability).',
    ],
    avoidWhen: [
      { when: 'A date field inside a form — use the date picker, which opens a calendar on demand.', instead: 'date-time' },
      { when: 'Picking a start and end date.', instead: 'range-calendar-grid' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'read-only', 'rtl'],
    ux: [
      'Arrow keys move by day, Page Up/Down by month, Enter selects; unavailable dates are visibly disabled.',
      'The calendar system follows the active culture (Gregorian or Persian), and week start follows the locale.',
      'Today is marked but not selected by default.',
    ],
    look: [
      'The selected day uses the accent fill; today uses an accent outline; other days are neutral.',
      'Day numbers 14px, weekday headers 12px slate-500, cells use control radius (rounded-md).',
    ],
    accessibility: [
      'Uses grid semantics with each day announced as a full date; target size at least 24×24 px.',
    ],
    examples: {
      do: ['Appointment portal → month grid showing bookable days.'],
      dont: ['An always-open calendar for a "Birth date" field in a profile form.'],
    },
    evidence: ['react-aria-datepicker', 'wcag-target-size', 'wai-aria-apg-grid'],
  },
  {
    componentId: 'range-calendar-grid',
    useWhen: [
      'An always-visible month grid for picking a start and end date where the span itself is the content (leave request, booking stay).',
    ],
    avoidWhen: [
      { when: 'A date range filter or form field — use the date range picker that opens on demand.', instead: 'date-time' },
      { when: 'A single date.', instead: 'calendar-grid' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'invalid', 'rtl'],
    ux: [
      'The first click sets the start, the second the end; hovering previews the range in between.',
      'Ranges that cross disabled dates are rejected with an inline message.',
      'Show the selected range as text below the grid ("3–10 Sep, 8 days").',
    ],
    look: [
      'Start and end use the accent fill; days in between use a light accent wash; everything else is neutral.',
      'Same type and radius as the single calendar grid.',
    ],
    accessibility: [
      'Start, end and in-range days are announced, not shown by color alone.',
    ],
    examples: {
      do: ['HR package → leave request with an inline range calendar and "8 days" summary.'],
      dont: ['Two separate calendar grids for start and end.'],
    },
    evidence: ['react-aria-datepicker', 'wai-aria-apg-grid', 'wcag-22'],
  },
  {
    componentId: 'kbd',
    useWhen: [
      'Show a keyboard shortcut next to a command, in a tooltip, menu item or help text (Ctrl + K).',
    ],
    avoidWhen: [
      { when: 'Code, commands or file paths.', instead: 'snippet' },
      { when: 'A clickable label or tag.', instead: 'chip' },
    ],
    states: ['default', 'rtl'],
    ux: [
      'Show the platform modifier (Ctrl on Windows, Cmd on Mac) and only advertise shortcuts that actually work.',
      'Key order stays left to right even in RTL because it describes physical keys.',
    ],
    look: [
      'Keys are 12px font-mono on a muted slate well with 1px border and badge radius (rounded-sm); never accent.',
      'Keys separated by a small gap, with no "+" glyph unless space is tight.',
    ],
    accessibility: [
      'Use the kbd element so assistive tech announces it as keyboard input.',
    ],
    examples: {
      do: ['Command palette trigger → "Search" with Ctrl K keys beside it.'],
      dont: ['A kbd chip for "npm run dev".'],
    },
    evidence: ['material-components', 'fluent-components'],
  },
  {
    componentId: 'grid-stacked-lines-cell',
    useWhen: [
      'A grid cell that shows a primary value with one secondary meta line under it (name over code, title over date), saving a column.',
    ],
    avoidWhen: [
      { when: 'The field is a single newline-delimited string from the server.', instead: 'grid-newline-stacked-lines-cell' },
      { when: 'Users need to sort or filter by the secondary value — give it its own column.', instead: 'grid' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Keep to two lines (three at most); the first line is the value users scan and sort by.',
      'Truncate each line with an ellipsis and show the full text in a tooltip.',
    ],
    look: [
      'Primary line 14px semibold slate-900, secondary 12px slate-500; start-aligned by default.',
      'No colored text unless the secondary line is a status.',
    ],
    accessibility: [
      'Lines read in order as one cell; the column header names both values.',
    ],
    examples: {
      do: ['Users grid → name with email underneath in one column.'],
      dont: ['Four stacked lines making every row twice as tall.'],
    },
    evidence: ['carbon-data-table', 'react-aria-table'],
  },
  {
    componentId: 'grid-newline-stacked-lines-cell',
    useWhen: [
      'A grid cell whose value is one newline-delimited field (address lines, multi-value text) that should render as stacked lines.',
    ],
    avoidWhen: [
      { when: 'Two separate fields that you combine in the cell.', instead: 'grid-stacked-lines-cell' },
      { when: 'Long free text such as notes — show a preview and open details instead.', instead: 'popover-tooltip' },
    ],
    states: ['empty', 'overflow', 'rtl'],
    ux: [
      'Drop empty lines; cap visible lines at three and show the rest in a tooltip.',
      'An empty value renders the grid empty-cell marker consistently with other cells.',
    ],
    look: [
      'All lines 14px regular slate-700, or the first line semibold when it is the main value.',
      'Line height stays compact so row height grows predictably.',
    ],
    accessibility: [
      'Line breaks are real breaks, so screen readers pause between lines.',
    ],
    examples: {
      do: ['Customers grid → postal address split into street and city lines.'],
      dont: ['A 20-line note dumped into a grid cell.'],
    },
    evidence: ['carbon-data-table', 'react-aria-table'],
  },
  {
    componentId: 'grid-count-badge-button',
    useWhen: [
      'A grid column whose value is a count of related items that opens that related list or detail (participants, attachments).',
    ],
    avoidWhen: [
      { when: 'A count that opens nothing — show plain text.', instead: 'plain-text' },
      { when: 'An unread or pending indicator on an avatar or icon.', instead: 'notification-badge' },
      { when: 'A count of messages with a preview line.', instead: 'grid-thread-affordance' },
    ],
    states: ['hover', 'focus', 'pressed', 'disabled', 'empty', 'rtl'],
    ux: [
      'Activating the button opens the related list in a drawer or dialog without leaving the grid.',
      'A count of 0 is still shown but the button is disabled or opens an empty state with the next action.',
      'Use plainUntilHover chrome in dense grids so a column of badges does not shout.',
    ],
    look: [
      'Icon 12–14px plus 12px semibold count on a neutral slate badge (rounded-sm); no accent or status color at rest.',
      'Center-aligned in a narrow column.',
    ],
    accessibility: [
      'Has an accessible name with the count and what it opens ("3 participants, open list").',
      'The target is at least 24×24 px even when the badge is small.',
    ],
    examples: {
      do: ['Meetings grid → "Participants" column with a 5 badge that opens the participant drawer.'],
      dont: ['A red count badge in every row.'],
    },
    evidence: ['carbon-data-table', 'wcag-target-size'],
  },
  {
    componentId: 'toolbar-field-filters-mode-toggle',
    useWhen: [
      'A list toolbar that offers a second, field-by-field filter mode (a panel of per-field filters) in addition to the quick search.',
    ],
    avoidWhen: [
      { when: 'A list with one or two simple filters — show them inline in the toolbar.', instead: 'toolbar-filter-select-menu' },
      { when: 'Dashboard-wide filters that apply to many widgets.', instead: 'filter-bar' },
    ],
    states: ['hover', 'focus', 'pressed', 'selected', 'phone', 'rtl'],
    ux: [
      'Toggling opens or closes the field filter panel; active filters remain applied when the panel is closed and are shown as a count.',
      'The mode is remembered per list when a storage key is set.',
      'Use the labeled "Filter" presentation when the toolbar has room; icon-only needs a tooltip.',
    ],
    look: [
      'Neutral toggle-off chrome at rest and the accent toggle-on state when active; it is never the toolbar primary action.',
      'Icon 14px; a leading separator only when it starts a new toolbar cluster.',
    ],
    accessibility: [
      'Exposes aria-pressed and an accessible name ("Field filters").',
    ],
    examples: {
      do: ['Members list → Filter toggle that opens per-field filters for region and status.'],
      dont: ['A filled primary-colored Filter button next to "Create".'],
    },
    evidence: ['wai-aria-apg-toolbar', 'radix-toolbar', 'carbon-data-table'],
  },
  {
    componentId: 'field-rows-filter-stack',
    useWhen: [
      'Lay out several rows of field filters vertically inside the field-by-field filter panel (one row per field group).',
    ],
    avoidWhen: [
      { when: 'A single row of filters in the main toolbar.', instead: 'toolbar' },
      { when: 'Composing complex boolean conditions across fields.', instead: 'where-builder' },
    ],
    states: ['empty', 'phone', 'rtl'],
    ux: [
      'Order rows by how often users filter on them; most-used first.',
      'Each row wraps its filters on narrow widths instead of scrolling horizontally.',
    ],
    look: [
      'Rows separated by 8px gap on a neutral surface; no per-row background colors.',
      'Filter labels 12–14px slate-500 to match toolbar filter chrome.',
    ],
    accessibility: [
      'Each row is a labeled group so screen readers announce which filter set they are in.',
    ],
    examples: {
      do: ['Members list filter panel → identity row then location row.'],
      dont: ['Ten rows of filters each with a different tinted background.'],
    },
    evidence: ['carbon-data-table', 'wai-aria-apg-patterns'],
  },
  {
    componentId: 'collapsible-field-filter-panel',
    useWhen: [
      'A secondary panel under a list toolbar that holds membership filters and the field filter rows, opened by the field filters mode toggle.',
    ],
    avoidWhen: [
      { when: 'Generic show / hide content unrelated to filtering.', instead: 'accordion-disclosure' },
      { when: 'Filters for a dashboard rather than a list.', instead: 'filter-bar' },
    ],
    states: ['default', 'empty', 'phone', 'rtl'],
    ux: [
      'Opens and closes in place without moving the grid scroll position; applied filters survive collapsing.',
      'Provides a single "Clear filters" action when any filter is set.',
      'On phone it opens full width above the list.',
    ],
    look: [
      'Neutral muted surface (slate-50) with 1px slate border and card radius; no accent fill.',
      'Inner padding 12px; rows use the field rows filter stack spacing.',
    ],
    accessibility: [
      'The toggle that opens it references it with aria-controls and aria-expanded.',
    ],
    examples: {
      do: ['Members list → collapsible panel with membership row above field filters.'],
      dont: ['A collapsible filter panel that resets every filter when closed.'],
    },
    evidence: ['carbon-data-table', 'wai-aria-apg-patterns'],
  },
  {
    componentId: 'filter-panel-section',
    useWhen: [
      'Wrap one row of related filters (identified by a section key) inside a field-by-field filter stack.',
    ],
    avoidWhen: [
      { when: 'Grouping fields in an edit form.', instead: 'field-container' },
      { when: 'Generic page sections.', instead: 'html-section' },
    ],
    states: ['default', 'rtl'],
    ux: [
      'Use one section per logical filter group with a stable section key so saved filter layouts survive reorders.',
      'A section with no filters available is hidden, not shown empty.',
    ],
    look: [
      'Presentation-only shell: no own background, border or color beyond the stack spacing.',
      'Child filters keep their own sizes; the section adds no extra padding.',
    ],
    accessibility: [
      'When the section has a visible title, it labels the group; otherwise give it an aria-label.',
    ],
    examples: {
      do: ['Filter stack → "identity" section holding name and national id filters.'],
      dont: ['A filter panel section used as a card on a dashboard.'],
    },
    evidence: ['carbon-data-table', 'wai-aria-apg-patterns'],
  },
  {
    componentId: 'toolbar-filter-select-menu',
    useWhen: [
      'A compact single-choice filter in a toolbar or filter row with a short fixed list (Gender, Status) and an "All" option.',
    ],
    avoidWhen: [
      { when: 'The filter allows several values at once.', instead: 'toolbar-filter-multi-select' },
      { when: 'A select inside an edit form.', instead: 'selection-fields' },
      { when: 'More than ~15 options or options from the server — use a searchable combobox.', instead: 'selection-fields' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'overflow', 'rtl'],
    ux: [
      'The closed button shows the filter name and value ("Gender: All"), so an applied filter is visible at a glance.',
      'Selecting applies the filter immediately; "All" clears it.',
      'The menu is portaled so it is never clipped by the grid or panel.',
    ],
    look: [
      'Neutral toolbar chrome (control radius, 14px text); an applied value may use the accent "on" state, the "All" state stays neutral.',
      'Menu uses SHADOW_FLOATING and card radius.',
    ],
    accessibility: [
      'Accessible name comes from ariaLabel and includes the current value.',
    ],
    examples: {
      do: ['Members list toolbar → "Gender: All" menu with Male / Female.'],
      dont: ['A toolbar filter select with 300 schools and no search.'],
    },
    evidence: ['radix-dropdown-menu', 'wai-aria-apg-toolbar', 'carbon-data-table'],
  },
  {
    componentId: 'toolbar-filter-multi-select',
    useWhen: [
      'A toolbar or filter-row filter where users pick several values and optionally choose OR / AND matching (Institutes, Tags).',
    ],
    avoidWhen: [
      { when: 'Only one value can apply at a time.', instead: 'toolbar-filter-select-menu' },
      { when: 'Several values chosen inside an edit form.', instead: 'selection-fields' },
      { when: 'Conditions across different fields.', instead: 'where-builder' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'empty', 'overflow', 'rtl'],
    ux: [
      'The closed button shows the filter name and a summary ("Institutes: 3 selected"), never a long comma list.',
      'Offer OR / AND only when tags can co-exist on one record; default to OR.',
      'Selections apply on close or immediately, consistently across the product, with one "Clear" action.',
    ],
    look: [
      'Same neutral chrome as the single toolbar filter; checked items use the accent check, not a colored row.',
      'Menu list scrolls after ~8 items with a search box when the list is long.',
    ],
    accessibility: [
      'Menu items are checkboxes (menuitemcheckbox) announced with checked state; the match logic control has a label.',
    ],
    examples: {
      do: ['Students list → "Institutes" multi-select with 3 chosen and OR matching.'],
      dont: ['A multi-select that shows every chosen value inline, stretching the toolbar.'],
    },
    evidence: ['radix-dropdown-menu', 'wai-aria-apg-patterns', 'carbon-data-table'],
  },
  {
    componentId: 'grid-two-pane-cell',
    useWhen: [
      'A wide grid cell that needs two related blocks side by side (requester details beside request details) with a divider.',
    ],
    avoidWhen: [
      { when: 'The two blocks are independent values users sort by — use two columns.', instead: 'grid' },
      { when: 'Two lines of the same value.', instead: 'grid-stacked-lines-cell' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Pair with a dual column header so each pane is labeled.',
      'Each pane truncates independently; on narrow widths the panes stack.',
    ],
    look: [
      'The end pane has a 1px slate start border (border-s) so the divider mirrors in RTL.',
      'Pane text 12–14px; no background tint on either pane.',
    ],
    accessibility: [
      'The header labels both panes, so each pane reads with its label.',
    ],
    examples: {
      do: ['Requests grid → requester pane beside request pane under a dual header.'],
      dont: ['Two-pane cells in every column of a grid.'],
    },
    evidence: ['carbon-data-table', 'react-aria-table'],
  },
  {
    componentId: 'grid-dual-column-header',
    useWhen: [
      'A grid column header that labels a two-pane or stacked cell with two stacked labels and a divider (Requester / Request).',
    ],
    avoidWhen: [
      { when: 'A column with one value — use the normal header.', instead: 'grid' },
    ],
    states: ['default', 'rtl'],
    ux: [
      'The labels match the order of the panes or lines in the cell below.',
      'Sorting, when offered, applies to the primary label value.',
    ],
    look: [
      'Both labels use grid header type (12–14px semibold slate-600), separated by a 1px slate divider.',
      'Header height grows to two lines only in this column; label alignment matches the cell panes below (start-aligned, mirrored in RTL).',
    ],
    accessibility: [
      'The header accessible name contains both labels.',
    ],
    examples: {
      do: ['Requests grid → "Requester / Request" header over a two-pane cell.'],
      dont: ['A dual header over a cell that shows only one value.'],
    },
    evidence: ['carbon-data-table', 'react-aria-table'],
  },
  {
    componentId: 'inline-breadcrumb-links',
    useWhen: [
      'Show a hierarchical location path inside a grid cell or detail (Province | District | School), where some segments open that level.',
    ],
    avoidWhen: [
      { when: 'Page-level navigation path in the shell header.', instead: 'breadcrumbs' },
      { when: 'A plain address with no navigation.', instead: 'grid-newline-stacked-lines-cell' },
    ],
    states: ['hover', 'focus', 'overflow', 'rtl'],
    ux: [
      'Only segments that open something are links; the rest are plain text.',
      'Separators and segment order follow reading direction in RTL.',
      'Long paths wrap onto the next line rather than truncating the last, most specific segment.',
    ],
    look: [
      'Link segments use link ink with underline on hover; parent lines slate-500, the last line semibold slate-800.',
      '12–14px text; no chip or pill chrome around segments.',
    ],
    accessibility: [
      'Link segments are buttons or links with accessible names that include the level ("Open district Tehran").',
    ],
    examples: {
      do: ['Schools grid → "Province | District" over "Circle | School" with province and district clickable.'],
      dont: ['Every segment styled as a link when none of them navigate.'],
    },
    evidence: ['wcag-22', 'carbon-components'],
  },
  {
    componentId: 'status-chip-with-nested-date',
    useWhen: [
      'A status in a grid or detail that carries the date it was reached (Approved · 1403/09/12) in one compact chip.',
    ],
    avoidWhen: [
      { when: 'A status without a date.', instead: 'chip' },
      { when: 'A history of status changes.', instead: 'record-subject-timeline' },
    ],
    states: ['default', 'empty', 'rtl'],
    ux: [
      'Status tone follows meaning: emerald success, amber pending, rose/red rejected, slate draft — the same mapping everywhere.',
      'Dates use the active culture calendar and digits.',
    ],
    look: [
      'Status chip with pill radius, 12px semibold label; the nested date is a 12px font-mono inset chip in a lighter tone.',
      'Status hues are Tier 3 small-area color; never accent.',
    ],
    accessibility: [
      'The status label is text, so color is never the only cue; the date is part of the accessible name.',
    ],
    examples: {
      do: ['Requests grid → "Approved" emerald chip with the decision date nested.'],
      dont: ['A violet chip for "Rejected" on one page and rose on another.'],
    },
    evidence: ['carbon-components', 'wcag-22'],
  },
  {
    componentId: 'grid-thread-affordance',
    useWhen: [
      'A grid column that opens a record-scoped message thread, showing the message count and a preview of the latest message.',
    ],
    avoidWhen: [
      { when: 'A count of related items that is not a conversation.', instead: 'grid-count-badge-button' },
      { when: 'Full chat with an assistant.', instead: 'ai-chat-panel' },
    ],
    states: ['hover', 'focus', 'empty', 'overflow', 'rtl'],
    ux: [
      'With no messages, show the compose hint ("Start thread") so the action is discoverable.',
      'The preview line truncates to one line; opening the thread happens in a drawer without leaving the grid.',
    ],
    look: [
      'Count on a neutral badge, preview 12px slate-600 (muted variant slate-400); no accent at rest.',
      'Icon 14px with a 6px gap to the count.',
    ],
    accessibility: [
      'The open button has an accessible name with the count ("Open message thread, 2 messages").',
    ],
    examples: {
      do: ['Applications grid → "Messages" column with "2" and the latest reply preview.'],
      dont: ['A preview line that wraps to four lines in every row.'],
    },
    evidence: ['carbon-data-table', 'wcag-target-size'],
  },
  {
    componentId: 'avatar-with-caption',
    useWhen: [
      'A dense grid or list cell showing a person photo (or gender placeholder) with a short identifier under it (personnel number).',
    ],
    avoidWhen: [
      { when: 'Name and role shown beside the avatar.', instead: 'user-card' },
      { when: 'An avatar alone.', instead: 'avatar' },
    ],
    states: ['loading', 'error', 'overflow', 'rtl'],
    ux: [
      'A missing or broken photo falls back to the gender placeholder, never a broken image.',
      'Long captions truncate with the full value in a tooltip.',
    ],
    look: [
      'Caption 12px font-mono; caption tone neutral by default, info or danger only when it means something.',
      'Avatar uses full radius at a fixed size so grid rows stay even.',
    ],
    accessibility: [
      'The image alt names the person, or is empty when the name is already in the row.',
    ],
    examples: {
      do: ['Personnel grid → photo with personnel number caption in the first column.'],
      dont: ['A caption with the full name and title crammed under a 43px avatar.'],
    },
    evidence: ['material-components', 'wcag-22'],
  },
  {
    componentId: 'user-card',
    useWhen: [
      'Identify a person with avatar, name and a short description (role, email) in headers, lists, assignee fields and hover previews.',
    ],
    avoidWhen: [
      { when: 'Only the avatar fits.', instead: 'avatar' },
      { when: 'A full profile with many fields.', instead: 'description-list' },
    ],
    states: ['loading', 'overflow', 'rtl'],
    ux: [
      'Name first, description second; both truncate with a tooltip.',
      'When clickable, the whole block opens the person, not just the avatar.',
    ],
    look: [
      'Name 14px semibold slate-900, description 12px slate-500; avatar full radius sized sm/md/lg consistently per surface.',
      'No card background unless it sits in a card grid; accent never colors the name.',
    ],
    accessibility: [
      'The avatar image is decorative (empty alt) because the name is visible text.',
    ],
    examples: {
      do: ['Ticket detail → assignee user card "Ada Lovelace · Product designer".'],
      dont: ['A user card with a tinted violet background per role.'],
    },
    evidence: ['material-components', 'fluent-components'],
  },
  {
    componentId: 'snippet',
    useWhen: [
      'Show a short read-only command, token, URL or code line that users copy (npm run dev, API base URL).',
    ],
    avoidWhen: [
      { when: 'Editable code or JSON.', instead: 'code-editor' },
      { when: 'Long code listings with highlighting.', instead: 'codes' },
      { when: 'A keyboard shortcut.', instead: 'kbd' },
    ],
    states: ['hover', 'focus', 'overflow', 'rtl'],
    ux: [
      'The copy button confirms with a brief "Copied" state or toast.',
      'Long lines scroll horizontally, never wrap mid-token.',
      'Code stays left to right even inside RTL pages.',
    ],
    look: [
      '12–14px font-mono on a muted slate well with control radius; no syntax colors for single lines.',
      'Copy is a neutral icon button, not an accent button.',
    ],
    accessibility: [
      'The copy button has an accessible name ("Copy command") and the result is announced.',
    ],
    examples: {
      do: ['API keys page → base URL snippet with a copy button.'],
      dont: ['A snippet used to show an editable JSON config.'],
    },
    evidence: ['carbon-components', 'material-components'],
  },
  {
    componentId: 'hover-card',
    useWhen: [
      'A rich, non-essential preview of a linked object (person, record) shown on hover or focus without navigating.',
    ],
    avoidWhen: [
      { when: 'A short plain-text hint.', instead: 'popover-tooltip' },
      { when: 'Content with actions the user must reach, or anything required on touch — use a popover opened by click.', instead: 'popover-tooltip' },
    ],
    states: ['hover', 'focus', 'phone', 'rtl'],
    ux: [
      'Opens after a short delay and also on keyboard focus; never contains the only path to information.',
      'On touch devices there is no hover, so the trigger must still work as a normal link.',
      'Placement flips in RTL (bottom-start follows reading direction).',
    ],
    look: [
      'Floating surface with SHADOW_FLOATING and card radius (rounded-lg); title 14px semibold, description 12–14px slate-600.',
      'Width capped around 320px; no accent fill.',
    ],
    accessibility: [
      'The trigger is a focusable link; the card is dismissible with Escape and does not trap focus.',
    ],
    examples: {
      do: ['Ticket grid → hover a requester name to preview their user card.'],
      dont: ['A hover card holding the record Delete button.'],
    },
    evidence: ['wcag-22', 'radix-dropdown-menu', 'material-components'],
  },
  {
    componentId: 'context-menu',
    useWhen: [
      'Secondary actions on an item opened by right-click or long-press in canvases, trees and boards, as a shortcut to actions available elsewhere.',
    ],
    avoidWhen: [
      { when: 'The only way to reach an action — it must also exist in a visible menu or toolbar.', instead: 'toolbar' },
      { when: 'A row actions menu in a grid — use the visible row action button menu.', instead: 'buttons' },
    ],
    states: ['hover', 'focus', 'disabled', 'phone', 'rtl'],
    ux: [
      'Items are verbs in sentence case ("Rename", "Delete"); destructive items go last after a separator and still confirm.',
      'Opens with Shift+F10 or the Menu key for keyboard users; arrow keys move, Escape closes and returns focus.',
      'On touch, long-press opens it.',
    ],
    look: [
      'Menu surface with SHADOW_FLOATING, card radius, 14px items with 14px icons; destructive item text in red, not a red fill.',
      'Shortcut hints sit at the end edge in 12px slate-500 using kbd chrome; separators are 1px slate lines between action groups.',
    ],
    accessibility: [
      'Uses menu / menuitem roles and returns focus to the target on close.',
    ],
    examples: {
      do: ['Designer canvas → right-click a node for Open / Rename / Delete, all also in the inspector.'],
      dont: ['A context menu that is the only place to delete a record.'],
    },
    evidence: ['radix-dropdown-menu', 'wai-aria-apg-patterns', 'apple-hig-components'],
  },
  {
    componentId: 'command-palette',
    useWhen: [
      'A global Ctrl+K search over commands and destinations for power users in Studio.',
    ],
    avoidWhen: [
      { when: 'Searching records in a list.', instead: 'search' },
      { when: 'The only path to a page or command — it must also exist in navigation.', instead: 'sidebar-menu' },
    ],
    states: ['focus', 'selected', 'empty', 'loading', 'overflow', 'rtl'],
    ux: [
      'Ctrl+K (Cmd+K on Mac) opens it with focus in the search input; Escape closes and returns focus.',
      'Results are verbs or destinations with a hint ("Studio"); arrow keys move, Enter runs.',
      'No results shows "No commands for …" with the typed term.',
    ],
    look: [
      'Centered overlay with SHADOW_MODAL, card radius; input 14px, hints 12px slate-500, the active item uses a neutral or light accent wash.',
      'Width capped around 640px with results limited to about 8 visible rows before scrolling; group headings use the 12px eyebrow style.',
    ],
    accessibility: [
      'Dialog with an accessible name; input is a combobox controlling the result listbox with aria-activedescendant.',
    ],
    examples: {
      do: ['Studio → Ctrl+K "base comp" jumps to Base Components.'],
      dont: ['A command palette as the only way to reach Settings.'],
    },
    evidence: ['wai-aria-apg-dialog', 'react-aria-combobox', 'fluent-components'],
  },
  {
    componentId: 'sortable-list',
    useWhen: [
      'Let users set the order of a short list (≤ ~30 items) by drag handle, such as menu items, pipeline stages or column order.',
    ],
    avoidWhen: [
      { when: 'Moving items between status columns.', instead: 'kanban' },
      { when: 'Moving items between two lists (available / selected).', instead: 'transfer-list' },
      { when: 'Reordering a large dataset — use a sort-order field in the grid.', instead: 'grid' },
    ],
    states: ['hover', 'focus', 'pressed', 'disabled', 'empty', 'phone', 'rtl'],
    ux: [
      'Each item has a visible drag handle; keyboard users pick up with Space, move with arrows and drop with Space.',
      'Order saves with a toast or with the form Save, consistently per surface.',
      'On phone the handle stays at least 24px wide so scroll and drag do not conflict.',
    ],
    look: [
      'Rows are neutral with 1px slate borders; the dragged row lifts to SHADOW_FLOATING; no accent except the focus ring.',
      'Drag handle is a 14px slate grip icon at the start edge (mirrored in RTL); the drop position shows as a 2px neutral line.',
    ],
    accessibility: [
      'Handles have accessible names ("Reorder Inbox") and moves are announced.',
    ],
    examples: {
      do: ['Pipeline settings → reorder stages Inbox, In progress, Review, Done.'],
      dont: ['Drag-only reordering with no keyboard support.'],
    },
    evidence: ['react-aria-kanban', 'wcag-22', 'wcag-target-size'],
  },
  {
    componentId: 'comparison-slider',
    useWhen: [
      'Compare two images of the same subject (before / after, original / processed) by dragging a divider.',
    ],
    avoidWhen: [
      { when: 'Comparing data values.', instead: 'chart' },
      { when: 'Comparing text or code versions — use a diff view in the code editor.', instead: 'code-editor' },
    ],
    states: ['hover', 'focus', 'phone', 'rtl'],
    ux: [
      'Both sides are labeled ("Before", "After") and the divider starts at 50%.',
      'The divider moves by drag, by tapping, and by arrow keys.',
    ],
    look: [
      'Neutral 2px divider with a round handle; labels 12px on a slate overlay chip; frame uses card radius.',
      'The handle is at least 24px across and keeps contrast on both light and dark images with a white ring and SHADOW_RAISED.',
    ],
    accessibility: [
      'The divider is a slider with an accessible name and value ("Comparison, 50%").',
    ],
    examples: {
      do: ['Media package → before / after of an image crop.'],
      dont: ['A comparison slider for two revenue numbers.'],
    },
    evidence: ['wai-aria-apg-patterns', 'wcag-target-size'],
  },
  {
    componentId: 'mermaid-diagram',
    useWhen: [
      'Render a flowchart, sequence or entity diagram from Mermaid text in docs, help panels or generated explanations.',
    ],
    avoidWhen: [
      { when: 'Data charts with axes and values.', instead: 'chart' },
      { when: 'An interactive, editable diagram or workflow canvas.', instead: 'visual-engines' },
    ],
    states: ['loading', 'error', 'overflow', 'rtl'],
    ux: [
      'Shows a loading label while rendering and a readable error with the source when the Mermaid text is invalid.',
      'Large diagrams scroll inside their frame rather than shrinking text below 12px.',
    ],
    look: [
      'Neutral slate nodes and lines; Tier 2 hues only when a node color is a category.',
      'Diagram sits on a neutral surface with card radius.',
    ],
    accessibility: [
      'Provide a text alternative (title plus short description or the source) for the diagram.',
    ],
    examples: {
      do: ['Package docs → "Intake → Review → Publish" flowchart.'],
      dont: ['A Mermaid pie chart for monthly sales.'],
    },
    evidence: ['wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'virtualized-list',
    useWhen: [
      'A long (hundreds to thousands) single-column list that is not a table, such as logs, picker results or message lists.',
    ],
    avoidWhen: [
      { when: 'Records with comparable columns.', instead: 'grid' },
      { when: 'A short list (under ~100 rows) where virtualization only adds complexity.', instead: 'html-list' },
    ],
    states: ['loading', 'empty', 'error', 'overflow', 'rtl'],
    ux: [
      'Give the list a fixed height and keep row heights consistent so scrolling is smooth.',
      'Ctrl+F cannot find unmounted rows, so provide a search box for long lists.',
      'Empty shows a message with the next action instead of blank space.',
    ],
    look: [
      'Rows 14px with neutral dividers and hover wash; no zebra striping in accent.',
      'The list frame uses a 1px slate border and card radius, and the scrollbar stays visible so users can judge list length.',
    ],
    accessibility: [
      'Rows expose position in set (aria-setsize / aria-posinset) so assistive tech knows the full length.',
    ],
    examples: {
      do: ['Logs panel → 5,000 lines in a 320px virtualized list with a search box.'],
      dont: ['A virtualized list of 12 settings.'],
    },
    evidence: ['wai-aria-apg-patterns', 'carbon-components'],
  },
  {
    componentId: 'signature-pad',
    useWhen: [
      'Capture a handwritten signature for approval or consent forms where a drawn signature is required.',
    ],
    avoidWhen: [
      { when: 'Simple confirmation — a checkbox "I agree" or a confirm dialog is enough.', instead: 'choice-fields' },
      { when: 'Uploading a scanned signature image.', instead: 'file-media-input' },
    ],
    states: ['focus', 'disabled', 'read-only', 'invalid', 'empty', 'phone', 'rtl'],
    ux: [
      'Shows a baseline and a "Sign here" hint plus a Clear action; required signatures validate on submit.',
      'On phone the pad spans the full width and page scrolling is locked while drawing.',
    ],
    look: [
      'Neutral white pad with 1px slate border and control radius; ink is slate-900, never accent.',
      'The hint and baseline are 12px slate-400 and disappear once drawing starts; the Clear action is a neutral utility button.',
    ],
    accessibility: [
      'Offer a typed-name alternative for users who cannot draw, and label the pad.',
    ],
    examples: {
      do: ['Approval form → required signature with Clear and a typed-name option.'],
      dont: ['A signature pad to confirm deleting a draft.'],
    },
    evidence: ['wcag-22', 'apple-hig-components'],
  },
  {
    componentId: 'menubar',
    useWhen: [
      'A desktop-style editor with many commands grouped as File, Edit, View (designer, document or code editors).',
    ],
    avoidWhen: [
      { when: 'A page with a handful of actions.', instead: 'toolbar' },
      { when: 'Site or app navigation.', instead: 'sidebar-menu' },
    ],
    states: ['hover', 'focus', 'disabled', 'phone', 'rtl'],
    ux: [
      'Menu labels are single nouns; items are verbs with their shortcut shown.',
      'Arrow keys move between menus and items, Escape closes; menu order mirrors in RTL.',
      'On phone collapse to a single "More" menu.',
    ],
    look: [
      'Neutral bar with 14px labels, open menu uses SHADOW_FLOATING and card radius; no accent except focus.',
      'Bar height matches the page toolbar and the open menu label shows a neutral pressed state, not an accent fill.',
    ],
    accessibility: [
      'Uses menubar / menu / menuitem roles with roving focus.',
    ],
    examples: {
      do: ['Component Designer → File / Edit / View menubar with shortcuts.'],
      dont: ['A menubar on a CRUD list page with two actions.'],
    },
    evidence: ['wai-aria-apg-patterns', 'radix-dropdown-menu', 'apple-hig-components'],
  },
  {
    componentId: 'code-scanner',
    useWhen: [
      'Read a barcode or QR code with the device camera after the user explicitly starts scanning (asset tags, tickets, check-in).',
    ],
    avoidWhen: [
      { when: 'Desktop-only workflows where the code is typed or pasted — always offer a text field too.', instead: 'text-fields' },
      { when: 'Uploading a photo of a document.', instead: 'file-media-input' },
    ],
    states: ['loading', 'error', 'disabled', 'phone', 'rtl'],
    ux: [
      'The camera starts only after a "Start scanning" action and stops when a code is read or the user leaves.',
      'Permission denied or no camera shows a clear message with a manual entry fallback.',
      'A successful read confirms with the decoded value before acting on it.',
    ],
    look: [
      'Viewport uses card radius with a neutral frame and a simple target box; no decorative scan animations beyond reduced-motion-safe ones.',
      'The Start scanning button is the one accent action in its area; the error message uses red text with an icon, not a red panel.',
    ],
    accessibility: [
      'Manual entry is always available, and the result is announced to screen readers.',
    ],
    examples: {
      do: ['Inventory portal → "Scan asset tag" with a manual code field below.'],
      dont: ['A page that opens the camera on load.'],
    },
    evidence: ['wcag-22', 'apple-hig-components', 'material-components'],
  },
  {
    componentId: 'document-viewer',
    useWhen: [
      'Preview a PDF in-app beside its record, and offer Office files as open in a new tab or download.',
    ],
    avoidWhen: [
      { when: 'Images or video.', instead: 'media-players' },
      { when: 'Uploading or replacing the file.', instead: 'file-media-input' },
      { when: 'Rendering arbitrary external web pages.', instead: 'html-iframe' },
    ],
    states: ['loading', 'error', 'empty', 'phone'],
    ux: [
      'Always show the file title plus Open in new tab and Download actions.',
      'A failed or missing source shows an error with download as fallback, not an empty frame.',
      'On phone offer open in new tab instead of a cramped inline frame.',
    ],
    look: [
      'Header row with 14px semibold title and neutral icon buttons; frame uses card radius and a neutral border.',
      'Height is fixed from the 240 / 320 / 400 presets so the page does not jump while the PDF loads; loading shows a skeleton, not a spinner over white.',
    ],
    accessibility: [
      'The frame has a title naming the document; actions have accessible names.',
    ],
    examples: {
      do: ['Contract record → PDF preview with Download in the header.'],
      dont: ['An Office file forced into a blank iframe.'],
    },
    evidence: ['wcag-22', 'carbon-components'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
