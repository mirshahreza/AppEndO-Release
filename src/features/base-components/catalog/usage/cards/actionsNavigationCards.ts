import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/** Usage cards — Actions and Navigation families. */
export const ACTIONS_NAVIGATION_USAGE_CARDS = [
  {
    componentId: 'toolbar',
    useWhen: [
      'A list or grid page needs search and filters on the start side and page actions on the end side in one h-14 row: PAGE_TOOLBAR_SINGLE_ROW_CLASS with ToolbarSearchInput and ToolbarActionGroupWithRefresh.',
      'Several related actions need a predictable priority order and an overflow menu on narrow screens.',
      'A list switches between inline field filters and the List Filter where builder: ToolbarFieldFiltersModeToggle.',
      'An editor or selection needs a band of related tools (formatting, bulk actions on selected rows).',
    ],
    avoidWhen: [
      { when: 'A single standalone action, such as one Save in a form footer.', instead: 'buttons' },
      { when: 'Route navigation between pages.', instead: 'sidebar-menu' },
      { when: 'Drawing and canvas tools in a designer surface.', instead: 'canvas-toolbar' },
      { when: 'A page title or item identity inside a list toolbar — titles belong in the content header.' },
      { when: 'A second, unlabeled duplicate toolbar, or a phone layout that only clips actions instead of moving them to overflow.' },
    ],
    states: ['hover', 'focus', 'pressed', 'disabled', 'loading', 'overflow', 'phone', 'rtl'],
    ux: [
      'Order start to end: filters, view switch, tools, secondary, destructive (only where deleting is the page job), the one primary or create, then ToolbarRefreshButton last.',
      'At most one colored action per toolbar: one AppButton with intent primary or create; every other action is secondary, utility or a neutral icon button.',
      'Create shows Plus + "New" (or the entity name) from lg and an icon-only Plus below lg; with 2+ create targets it is one Plus AppSplitButton labeled "New".',
      'Only allowlisted glyphs stay icon-only (Refresh, Filter, Settings, More, Close, Back, Search, Expand/Collapse, Copy); every other action shows its label from lg, and Delete, Clear, Save or Publish are never icon-only.',
      'At most 5 visible actions besides Refresh; the row never wraps, and when width runs out low-priority actions move into the overflow menu before high-priority ones instead of losing their labels.',
      'Separate action groups of different categories with PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS, never with extra margins.',
      'On phone and tablet, keep the always-priority action visible and fold everything else, Refresh included, into the overflow menu; nothing is clipped off-screen.',
      'When rows are selected, a batch bar with the selected count, labeled bulk actions and Clear selection replaces the action cluster in the same band.',
      'Hide actions the user can never use; disable actions that are unavailable only now and say why in the tooltip.',
      'Pending actions show a spinner on the button that started them and disable only that button, not the whole toolbar.',
    ],
    look: [
      'Page toolbar is bg-white with border-b border-slate-200, px-3 sm:px-5 and no shadow; desktop height is lg:h-14 with every control h-8.',
      'All toolbar controls use size sm (h-8) or icon-md (h-8 w-8) with 14px Lucide icons (h-3.5 w-3.5) and the 6px control radius.',
      'Accent appears only on the single primary or create action and on pressed toggle tools; gray means disabled only.',
      'Destructive intents appear in a toolbar only when the action itself deletes (bulk delete), never as decoration.',
    ],
    accessibility: [
      'Toolbars with 3+ controls are role toolbar with an aria-label: one Tab stop, arrow keys move between controls, Home and End jump to the ends, and disabled controls stay focusable.',
      'Items in the overflow menu always show icon and text, in the same order as the toolbar.',
      'Icon-only buttons have aria-label and title from translation keys; pressed tools expose aria-pressed.',
      'Every control keeps at least a 24×24 px target, rising to 44px on coarse pointers.',
    ],
    examples: {
      do: [
        'Users list → search and role filter at the start, "New user" and Refresh at the end, one row at lg:h-14.',
        'Logs toolbar → Include archived checkbox and List Filter in the filters cluster, Refresh rightmost.',
      ],
      dont: [
        'A toolbar with a filled Create, a filled Export and a filled Import side by side.',
        'A rose "Clear" button used as decoration next to the page title.',
        'Eight icon-only actions at 1280px where only tooltips say what they do, wrapping onto a second row.',
      ],
    },
    evidence: ['wai-aria-apg-toolbar', 'radix-toolbar', 'fluent-components', 'carbon-components', 'carbon-data-table', 'nngroup-heuristics', 'wcag-target-size'],
  },
  {
    componentId: 'buttons',
    useWhen: [
      'Any labeled action: AppButton with an intent from buttonSemantics.ts (primary, create, cancel, confirm, secondary, utility, warning, destructive, destructive-soft, toggle-on, toggle-off) and a leading Lucide icon.',
      'Leaving a nested editor back to its list: WorkspaceBackIcon as the leading control of the content header.',
      'One primary action with related alternatives in a menu: AppSplitButton.',
      'Joined peer actions that act on the same object: AppButtonGroup.',
    ],
    avoidWhen: [
      { when: 'Switching between two to four views or modes — that is a selection, not an action cluster.', instead: 'segmented-control' },
      { when: 'Navigating to another page with link semantics.', instead: 'link-button' },
      { when: 'Several related actions in a page header that need priority and overflow.', instead: 'toolbar' },
      { when: 'An AppButton or ChevronLeft used as workspace back, a text-only labeled button, or loose adjacent AppButtons faking a joined group.' },
    ],
    states: ['hover', 'focus', 'pressed', 'disabled', 'loading', 'phone', 'rtl'],
    ux: [
      'One colored action per toolbar or dialog footer: only one button may use intent primary or create; all others use secondary, cancel, utility or confirm.',
      'Use intents by meaning: cancel for dismiss, confirm for positive reconcile such as Sync, utility for test and refresh, destructive-soft for clear and bulk delete, destructive only for the confirmed delete itself.',
      'Labels are a verb plus object in sentence case ("Create portal", "Save changes"), never "OK", "Submit" or "Click here".',
      'Dialog footer order start to end: auxiliary actions (Delete, Reset, Back), then Cancel, then the one primary at the end; Enter submits only a non-destructive primary.',
      'Async actions use isLoading, which sets disabled and aria-busy; the label stays so the button does not change width.',
      'Prefer explaining why an action is unavailable over a silently disabled button; a disabled button gets a title with the reason.',
      'WorkspaceBackIcon rotates its arrow in RTL so back always points toward the list.',
    ],
    look: [
      'Labeled buttons are size sm (h-8, px-3) with 6px control radius, 12px semibold label and a leading h-3.5 w-3.5 Lucide icon; text-only labeled buttons are invalid.',
      'Primary and create fill with the accent 600 stop (Tier 1); secondary, utility and cancel are neutral slate outlines; confirm, warning and destructive-soft are soft outlines in their fixed hue.',
      'Icon-only buttons are square: icon-sm (h-7 w-7) in dense rows and icon-md (h-8 w-8) in page toolbars.',
      'WorkspaceBackIcon is ghost slate at rest with an h-6 w-6 ArrowLeft on an h-8 w-8 target, no border or fill.',
    ],
    accessibility: [
      'Icon-only buttons, including WorkspaceBackIcon, always have an aria-label; the visible label is the accessible name for labeled buttons.',
      'Targets are at least 24×24 px and grow to 44px on coarse pointers; focus shows the accent ring.',
      'Destructive meaning is carried by the label and icon (Trash2), not by rose color alone.',
    ],
    examples: {
      do: [
        'Create portal dialog footer → Cancel (cancel, X icon) then Create (create, Plus icon) as the only filled button.',
        'Data Studio modeler → WorkspaceBackIcon "Back to Data Studio list" at the start of the content header.',
      ],
      dont: [
        'A dialog footer with a filled Save and a filled Publish next to each other.',
        'A "Delete" text-only button styled with a custom red class.',
      ],
    },
    evidence: ['fluent-components', 'material-components', 'carbon-components', 'wcag-target-size', 'nngroup-heuristics'],
  },
  {
    componentId: 'sidebar-menu',
    useWhen: [
      'Route navigation for a portal or Studio area with grouped links and registered responsive fallbacks: SidebarMenu inside SidebarMenuScrollArea.',
      'A navigation that must collapse to an icon rail on desktop and become a drawer on phone.',
      'Navigation items that carry a count badge or a one-line description.',
    ],
    avoidWhen: [
      { when: 'Switching peer panels inside one page without changing the route.', instead: 'tabs' },
      { when: 'Showing the current location in a hierarchy.', instead: 'breadcrumbs' },
      { when: 'Application-style menus of commands (File, Edit, View).', instead: 'menubar' },
      { when: 'Shipping the mega or drawer renderer stubs as the production choice, or icon-only items without accessible route labels.' },
    ],
    states: ['hover', 'focus', 'selected', 'loading', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'The active route is always marked and its group is expanded on load; group expansion defaults to accordion (one open group).',
      'Labels name destinations in sentence case and stay short; long labels truncate with a tooltip instead of wrapping into three lines.',
      'Collapsed rail mode shows icons with tooltips and keeps the active indicator.',
      'While the manifest loads, show the route loading state; an empty manifest shows one line explaining there is nothing to open yet.',
      'On phone the menu becomes the shell drawer and closes after a route is chosen.',
      'In RTL the sidebar sits on the start edge (right) and chevrons mirror.',
    ],
    look: [
      'The sidebar fill stays neutral; the accent goes only on the active item indicator and active text and icon (Tier 1 rule 2).',
      'Item labels are 14px, group headers use the 12px eyebrow style, badges 12px with rounded-sm or rounded-full counts.',
      'Group icons may use a Tier 2 category hue at rest; inactive items are slate.',
      'Admin shell sidebar sizes and spacing are locked; do not change them from a page.',
    ],
    accessibility: [
      'The menu is a nav landmark with an accessible name; the active link has aria-current page.',
      'Every icon-only item has an accessible route label; group toggles are buttons with aria-expanded.',
      'The active item is shown by indicator and weight, not by color alone.',
    ],
    examples: {
      do: [
        'Package portal → grouped SidebarMenu with a count badge on Inbox, collapsing to a rail on narrow desktop.',
        'Studio → active Data Studio item with the accent indicator and its group expanded on load.',
      ],
      dont: [
        'A sidebar with a saturated accent fill behind every item.',
        'Using the sidebar to switch between tabs of one record editor.',
      ],
    },
    evidence: ['material-navigation-rail', 'fluent-components', 'apple-hig-components', 'wcag-22'],
  },
  {
    componentId: 'breadcrumbs',
    useWhen: [
      'Showing where the current page sits in a hierarchy of three or more levels, with links back up: UiBreadcrumbs.',
      'Deep paths that must stay on one row by collapsing the middle items into a menu.',
      'A back-context trail on a nested page where the parent is not obvious from the sidebar.',
    ],
    avoidWhen: [
      { when: 'Showing progress through linear task steps.', instead: 'stepper' },
      { when: 'Switching between peer views of the same object.', instead: 'tabs' },
      { when: 'A short clickable path inside a grid cell or inline text.', instead: 'inline-breadcrumb-links' },
      { when: 'Using breadcrumbs as the page title, or letting them wrap to multiple rows.' },
    ],
    states: ['hover', 'focus', 'overflow', 'phone', 'rtl'],
    ux: [
      'The last item is the current page and is not a link; every earlier item links to its level.',
      'Collapse the middle items into a menu once the path exceeds the visible maximum (5 by default); the first and last items stay visible.',
      'Long labels truncate with a tooltip rather than wrap; the trail always stays on one row.',
      'On phone show the back-context preset (parent link only) instead of the full trail.',
      'In RTL the order reverses and chevron separators mirror.',
    ],
    look: [
      'Items are 12–14px slate text with slate separators; links get the accent only on hover and focus, and the current item is slate-900 semibold.',
      'Breadcrumbs sit above the page title, never replace it, and add no surface or border of their own.',
    ],
    accessibility: [
      'The trail is a nav landmark named "Breadcrumb" with an ordered list; the current item has aria-current page.',
      'Separators are decorative and hidden from assistive technology; the collapsed menu trigger has an accessible name.',
    ],
    examples: {
      do: [
        'Package portal → Customers / Acme Ltd / Invoices / INV-0042, middle items collapsed on tablet.',
        'File manager → folder path with the current folder as plain text.',
      ],
      dont: [
        'A breadcrumb wrapping onto two lines in a narrow header.',
        'A breadcrumb used to show wizard steps 1 / 2 / 3.',
      ],
    },
    evidence: ['wai-aria-apg-patterns', 'nngroup-heuristics', 'fluent-components', 'carbon-components'],
  },
  {
    componentId: 'accordion-disclosure',
    useWhen: [
      'Revealing one optional region such as advanced settings under a form: UiDisclosure.',
      'A long set of stacked sections where users usually need one or two at a time: UiAccordion.',
      'FAQ-style or settings groups whose headings let users scan before opening.',
    ],
    avoidWhen: [
      { when: 'Peer content that users switch between and compare, which needs tab semantics.', instead: 'tabs' },
      { when: 'Content every user must read or fill — hiding it adds clicks and hides errors.', instead: 'surface-box' },
      { when: 'Sequential steps that depend on each other.', instead: 'wizard' },
      { when: 'Sibling coordination inside a Disclosure, or an expansion trigger that is not a button.' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'invalid', 'phone', 'rtl'],
    ux: [
      'Headings name the content ("Advanced connection settings"), and a summary or status may show what is inside while closed.',
      'Choose single expansion for long lists and multiple when users compare sections; never auto-collapse a section the user is editing.',
      'A section that contains a validation error opens on submit and shows an invalid marker in its heading.',
      'Enter and Space toggle the heading; expansion state is preserved when the page re-renders.',
      'Heading actions must not be nested inside the trigger button.',
    ],
    look: [
      'Sections are neutral surfaces with rounded-lg; keep openHeaderTone none or slate, because a hue-tinted open header breaks the neutral-surface rule.',
      'Headings are 14px semibold (16px for top-level groups) with a slate chevron that rotates; a category icon may use a Tier 2 hue.',
      'Use the separated presentation with a small gap or the bordered presentation, one per page, not both.',
    ],
    accessibility: [
      'Each trigger is a button inside a heading, with aria-expanded and aria-controls pointing at its region.',
      'Open and invalid states are shown by chevron and marker text, not by color alone.',
    ],
    examples: {
      do: [
        'Create connection dialog → "Advanced settings" UiDisclosure closed by default.',
        'Settings → notification groups as a single-expansion UiAccordion with a status summary per heading.',
      ],
      dont: [
        'Required fields hidden in a closed accordion section with no error marker.',
        'Each accordion header tinted a different hue.',
      ],
    },
    evidence: ['wai-aria-apg-patterns', 'react-aria', 'heroui-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'tabs',
    useWhen: [
      'Switching between peer content panels in one local context, such as the views of one record or editor: UiTabs.',
      'Peer views of one object, up to 7 tabs, with short labels that fit on one row.',
      'Open documents in a workspace that the user closes, adds or reorders: the workspace-tabs pattern.',
    ],
    avoidWhen: [
      { when: 'Navigating between unrelated routes.', instead: 'sidebar-menu' },
      { when: 'Presenting wizard steps or document lifecycle actions.', instead: 'stepper' },
      { when: 'Two to four short modes or views of the same content.', instead: 'segmented-control' },
      { when: 'Long stacked sections where users need one or two at a time.', instead: 'accordion-disclosure' },
      { when: 'Using tabs for actions or multi-select, nesting tabs inside tabs, or wrapping tabs onto multiple rows.' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'overflow', 'phone', 'rtl'],
    ux: [
      'Order tabs by frequency of use with the most common first and selected by default; labels are one or two words in sentence case.',
      'Use manual activation (arrow keys move focus, Enter or Space selects) when panels are lazy or load data; automatic activation only for eager, cheap panels.',
      'Panels keep their state when the user switches away and back (lazy-keep lifecycle) so unsaved input is never lost.',
      'Close, add and reorder belong to workspace tabs only, never to content tabs; a dirty workspace tab shows a marker and asks before closing.',
      'When tabs do not fit, they scroll horizontally or move extra tabs into a menu; they never wrap to a second row.',
      'In RTL the tab order and the selected indicator mirror.',
    ],
    look: [
      'The selected tab indicator and selected text use the accent (Tier 1 "on" state); inactive tabs are slate, and the tab bar has no colored fill.',
      'Tab labels are 14px, badges and counts 12px; use one visual mode per tablist (label, icon plus label, or icon-only), never mixed.',
      'Prefer the line variant attached to its panel; the contained variant uses the control radius, not a pill.',
    ],
    accessibility: [
      'Uses tablist, tab and tabpanel roles with an accessible group name; each panel is labelled by its tab.',
      'Icon-only tabs have accessible names, disabled tabs stay discoverable, and the selected tab is marked by an indicator, not color alone.',
      'Tab targets are at least 24×24 px, and focus moves into the panel with Tab after the tablist.',
    ],
    examples: {
      do: [
        'Package record editor → Details, Tables, Pages, History as UiTabs with manual activation and kept panel state.',
        'Server Functions editor → open functions as workspace tabs with dirty markers and close buttons.',
      ],
      dont: [
        'Create wizard steps rendered as tabs the user can skip between.',
        'Ten content tabs wrapping onto two rows.',
      ],
    },
    evidence: ['wai-aria-apg-tabs', 'react-aria-tabs', 'heroui-tabs', 'fluent-tablist', 'material-tabs', 'carbon-tabs'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
