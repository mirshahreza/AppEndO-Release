import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/**
 * Usage cards — Layout family (canvas toolbar, toolbox panel, surface box, responsive card grid,
 * scroll area, dock pane, component layout, client component).
 */
export const LAYOUT_USAGE_CARDS = [
  {
    componentId: 'canvas-toolbar',
    useWhen: [
      'Actions that act on a canvas or design surface — zoom, undo and redo, fit, select tool — placed along one logical edge of that canvas (CanvasToolbar, CanvasToolbarGroup).',
      'A compact floating or attached tool strip that must overflow into a menu on narrow hosts instead of wrapping.',
    ],
    avoidWhen: [
      { when: 'Page-level CRUD actions (New, Refresh, Export) unrelated to a canvas.', instead: 'toolbar' },
      { when: 'Browsing a categorized catalog of insertable tools with search.', instead: 'toolbox-panel' },
      { when: 'An application menu bar with File, Edit and View menus.', instead: 'menubar' },
    ],
    states: ['hover', 'focus', 'pressed', 'disabled', 'overflow', 'phone', 'rtl'],
    ux: [
      'Group related actions (history, zoom, view) with a separator between groups, and keep the most used group first.',
      'Every icon button has a tooltip naming the action and its shortcut ("Zoom in (Ctrl +)").',
      'Toggle tools show a pressed state; disabled actions stay visible (Undo with no history is disabled, not hidden).',
      'When space runs out, trailing actions move into an overflow menu; no action becomes unreachable.',
      'The edge is logical (start, end, top, bottom), so a start toolbar sits on the right in RTL.',
      'On phone the toolbar becomes a single row along the bottom edge with overflow.',
    ],
    look: [
      'Icon buttons are size icon-sm with 14px Lucide glyphs in slate; the floating surface is white, rounded-lg, SHADOW_FLOATING.',
      'Accent appears only on the pressed (active) tool and focus rings, never on the toolbar fill.',
      'Gap 4px inside a group and an 8px separator between groups; no text labels unless the toolbar is full width.',
    ],
    accessibility: [
      'role="toolbar" with an aria-label naming the canvas, and arrow-key roving focus between buttons.',
      'Toggle buttons expose aria-pressed; icon buttons have aria-labels and 24×24 px minimum targets.',
    ],
    examples: {
      do: [
        'Workflow Engine canvas → floating start-edge toolbar with undo/redo, zoom in/out and fit-to-screen.',
        'Component Designer → attached top toolbar with pointer and pan tools as pressed toggles.',
      ],
      dont: [
        'Placing "New record" and "Export" buttons in a canvas toolbar on a list page.',
        'A canvas toolbar that hides Undo when the history is empty.',
      ],
    },
    evidence: ['wai-aria-apg-toolbar', 'radix-toolbar', 'fluent-components', 'wcag-target-size'],
  },
  {
    componentId: 'toolbox-panel',
    useWhen: [
      'Browsing categorized tools, widgets or blocks to insert into a designer or canvas, with optional search and drag insertion (ToolboxPanelItem, ToolboxPanelEmptyState).',
      'A palette of 10+ insertable items grouped in collapsible sections with short descriptions or badges.',
    ],
    avoidWhen: [
      { when: 'Navigation between application routes or pages.', instead: 'sidebar-menu' },
      { when: 'A handful of canvas actions such as zoom or undo.', instead: 'canvas-toolbar' },
      { when: 'Picking one value for a form field.', instead: 'selection-fields' },
    ],
    states: ['hover', 'focus', 'pressed', 'disabled', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Insertion never depends on drag alone: click or Enter on an item inserts it at the current selection.',
      'At least one section is expanded on open, and search shows matches across all sections with the query highlighted.',
      'An empty search result shows ToolboxPanelEmptyState with a Clear search action.',
      'Item labels are nouns in sentence case ("Date field"); descriptions are one line and truncate with a tooltip.',
      'On phone the toolbox opens as a bottom sheet with search first and tap-to-insert.',
    ],
    look: [
      'Panel surface stays neutral white or slate-50; section headers 12px semibold eyebrow with the neutral ink bar.',
      'Item icons may use one Tier 2 category hue; the item tile itself stays neutral and never gets a hue fill.',
      'Items are 14px labels with 12px slate-500 descriptions, 4px radius wells and 8px gaps.',
    ],
    accessibility: [
      'Sections are disclosure buttons with aria-expanded; items are buttons with accessible names that include their category when needed.',
      'Drag insertion has a keyboard path and an announcement of where the item was inserted.',
    ],
    examples: {
      do: [
        'Component Designer → toolbox with Basics, Data and Layout sections, search, and click-to-insert.',
        'Workflow Engine → node palette where each node icon carries its category hue on a neutral tile.',
      ],
      dont: [
        'A toolbox that can only add items by dragging with a mouse.',
        'Using the toolbox panel as the Studio route navigation.',
      ],
    },
    evidence: ['fluent-components', 'material-components', 'wai-aria-apg-patterns', 'nngroup-heuristics'],
  },
  {
    componentId: 'surface-box',
    useWhen: [
      'Grouping related workspace or tool content in a neutral panel with an optional title, icon and footer (AppSurfaceBox).',
      'A selectable or actionable panel in a workspace, such as a tool card or a status strip, with proper keyboard semantics.',
    ],
    avoidWhen: [
      { when: 'Grouping form fields in create, edit, wizard or Settings forms — use flat FormSection with a neutral ink bar, never a box.' },
      { when: 'Many comparable records that need sorting and columns.', instead: 'grid' },
      { when: 'Reflowing a set of dashboard or settings cards across columns.', instead: 'responsive-card-grid' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'loading', 'phone', 'rtl'],
    ux: [
      'A static box is not clickable; an actionable box is one button or link target, not a panel with a hidden click handler.',
      'Selectable boxes show selection by border and a check, and toggle with Space or Enter.',
      'Loading shows a skeleton inside the box at its final size so the layout does not jump.',
      'The title names the content ("Recent runs"); never repeat it as an inner header in the body.',
      'On phone, horizontal orientation stacks vertically and boxes take full width.',
    ],
    look: [
      'Body stays neutral (white card or slate inset) — never a large saturated or tinted fill; tone colors only the icon and small badges.',
      'Title 16px semibold or 14px semibold in compact density; subtitle 12px slate-500.',
      'rounded-lg (8px) with depth flat, bordered or SHADOW_RAISED; no ad-hoc shadows.',
      'Padding 12px compact or 16px default; selected uses an accent border, not an accent fill.',
    ],
    accessibility: [
      'Actionable boxes render as a button or link with an accessible name; selectable ones expose aria-pressed or aria-selected.',
      'Selection is not shown by color alone — a check icon or border weight change accompanies it.',
    ],
    examples: {
      do: [
        'Dashboard → "System health" surface box with a slate body and an emerald status icon in the header.',
        'Data Studio → selectable source boxes with a check and accent border on the chosen one.',
      ],
      dont: [
        'A create dialog that wraps each field group in AppSurfaceBox.',
        'A surface box with a full violet background to mark its category.',
      ],
    },
    evidence: ['nngroup-cards', 'fluent-components', 'material-components', 'wcag-22'],
  },
  {
    componentId: 'responsive-card-grid',
    useWhen: [
      'A few rich, visual items (≤ ~20) — dashboard widgets, settings tiles, picker cards — whose image or status should be seen at a glance.',
      'Cards that need a content minimum width and intrinsic column reflow (auto-fit or auto-fill with min(rem,100%)) instead of fixed column counts.',
    ],
    avoidWhen: [
      { when: 'Many comparable records (more than ~20) with columns users sort, filter or scan — use a table.', instead: 'grid' },
      { when: 'A list page that needs paging, selection and row actions over records.', instead: 'crud-set' },
      { when: 'Very long lists of uniform rows that need windowing.', instead: 'virtualized-list' },
    ],
    states: ['hover', 'focus', 'selected', 'loading', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Choose cards for few rich items and a table for many comparable records; 800 server functions as cards is a failure.',
      'Columns come from the card minimum width (simple or informational density), never from a fixed grid-cols-N on every viewport.',
      'Inside dialogs and narrow hosts, minmax uses min(rem,100%) so a single card never overflows horizontally.',
      'Loading shows skeleton cards at the final card size; an empty grid shows SectionEmptyState with the next action.',
      'A card is one click target that opens the item; secondary actions sit in a menu, not as many buttons per card.',
      'On phone the grid becomes one column; card order follows reading direction in RTL.',
    ],
    look: [
      'Cards are neutral white with rounded-lg, a slate border or SHADOW_RAISED, and no hue-tinted bodies.',
      'Card title 16px semibold (or 14px semibold for identifier titles in font-mono), meta 12px slate-500.',
      'Grid gap 8px for list hosts and 12–16px for dashboards; meaning goes on the card icon or badge (Tier 2), not the card fill.',
    ],
    accessibility: [
      'The grid is a list (ul/li or role="list") so screen readers announce the item count.',
      'Each card has one accessible name from its title and a visible focus ring around the whole card.',
    ],
    examples: {
      do: [
        'Settings home → six settings tiles in an auto-fit grid that reflows to one column on phone.',
        'Create portal → template picker cards with preview images in an auto-fill grid.',
      ],
      dont: [
        'Server Functions showing 800+ functions as cards instead of a sortable table.',
        'A fixed lg:grid-cols-4 grid that leaves orphan empty cells in a narrow dialog.',
      ],
    },
    evidence: ['nngroup-cards', 'carbon-data-table', 'material-components', 'apple-hig-components'],
  },
  {
    componentId: 'scroll-area',
    useWhen: [
      'A bounded region whose content overflows — a side list, a panel body, a horizontal chip strip — with the overlay thumb or a hidden bar (UiScrollArea).',
      'A horizontal strip of tabs or chips that needs start and end nudge marks instead of a visible scrollbar (variant nudge).',
    ],
    avoidWhen: [
      { when: 'Page-level document scroll — let the shell main area scroll the page.', instead: 'shell-foundation' },
      { when: 'Thousands of rows that need windowing for performance.', instead: 'virtualized-list' },
      { when: 'A data table with its own sticky header and column scroll.', instead: 'grid' },
    ],
    states: ['hover', 'focus', 'overflow', 'phone', 'rtl'],
    ux: [
      'A scroll area always has a bounded height or width from its parent; an unbounded host means nothing scrolls.',
      'Only one scroll owner per axis in a region — never nest two vertical scroll areas.',
      'A hidden bar still shows that content continues (fade or nudge marks) so users know to scroll.',
      'Nudge marks step by a fixed amount (default 72px) and disappear at the start or end.',
      'The vertical bar follows direction by default, so it sits on the left in RTL.',
      'On phone, touch scrolling works natively and nudge marks are optional.',
    ],
    look: [
      'The overlay thumb is thin slate and appears on hover or scroll; it never uses the accent.',
      'Nudge marks are 18px slate icons on a neutral band; no colored fades.',
      'Content padding stays inside the viewport so the thumb never covers text.',
    ],
    accessibility: [
      'A focusable scroll region (tabindex="0") has an accessible name when it holds non-focusable content, so keyboard users can scroll it.',
      'Nudge buttons have aria-labels ("Scroll forward") and are not the only way to reach hidden content.',
    ],
    examples: {
      do: [
        'Sidebar menu → UiScrollArea with the overlay thumb that follows direction in Persian.',
        'Grid toolbar → horizontal filter chip strip with nudge marks at both ends.',
      ],
      dont: [
        'A dialog body and an inner list both scrolling vertically at the same time.',
        'A scroll area with a hidden bar and no cue that more content exists.',
      ],
    },
    evidence: ['wcag-22', 'fluent-components', 'apple-hig-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'dock-pane',
    useWhen: [
      'A pane that sticks to the left, right, top or bottom edge of a layout host while the content beside it fills the rest (UiDockPane).',
      'Persistent side chrome such as a property rail, an output console at the bottom, or a fixed list beside an editor.',
    ],
    avoidWhen: [
      { when: 'A movable tool window the user drags around a canvas.', instead: 'floating-panel' },
      { when: 'In-page navigation trees between pages or sections.', instead: 'tree-view' },
      { when: 'A full page region preset with header, asides and footer.', instead: 'component-layout' },
      { when: 'A blocking overlay for persistent chrome.', instead: 'drawer' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'The docked pane has a fixed or resizable size and its own scroll; the content sibling takes the remaining space.',
      'Prefer logical docking for side panes so a start pane moves to the right in RTL.',
      'On phone a side-docked pane stacks above or below the content, or becomes a drawer, instead of squeezing it.',
    ],
    look: [
      'The pane is neutral (white or slate-50) separated by a 1px slate border on the docked side, no shadow.',
      'Pane headers use 14px semibold titles and 12px meta; no accent fills on the pane.',
    ],
    accessibility: [
      'A docked pane with a distinct purpose is a labelled region (role="region" or aside with aria-label).',
      'Keyboard focus order follows visual order: pane and content are reached in reading direction.',
    ],
    examples: {
      do: [
        'Server Functions editor → bottom-docked output console below the code editor.',
        'Data Studio modeler → right-docked column properties rail beside the table diagram.',
      ],
      dont: [
        'A docked side rail that stacks full width above the content on desktop.',
        'Using a modal drawer for a properties rail that should stay open while editing.',
      ],
    },
    evidence: ['fluent-components', 'material-navigation-rail', 'apple-hig-components', 'wcag-22'],
  },
  {
    componentId: 'component-layout',
    useWhen: [
      'Composing a page or component from a closed preset — form, editor-rail, inspector, settings-nav, dashboard or single — with optional header, footer and split asides (UiComponentLayout).',
      'A layout that needs fill height with resizable start or end asides instead of an ad-hoc flex shell.',
    ],
    avoidWhen: [
      { when: 'A single pane stuck to one edge beside content.', instead: 'dock-pane' },
      { when: 'Two resizable panes with no header or footer regions.', instead: 'split-pane' },
      { when: 'Simple horizontal or vertical stacking of a few elements.', instead: 'flex-column' },
    ],
    states: ['overflow', 'phone', 'rtl'],
    ux: [
      'Pick a registered preset; never add a one-off layout variant inside a feature.',
      'Fill height only inside a bounded host; in an unbounded host use content height.',
      'Each region owns its own scroll so the header and footer stay visible.',
      'Start and end asides follow direction, so the start aside is on the right in RTL.',
      'On phone asides collapse below the main region or behind a toggle; the main region keeps full width.',
    ],
    look: [
      'Regions are neutral surfaces divided by 1px slate borders; no tinted asides.',
      'Spacing follows density: compact 8px and default 12–16px region padding on the 4px scale.',
      'Split handles are thin slate lines that show the accent only on focus.',
    ],
    accessibility: [
      'Regions use landmarks (header, main, aside, footer) with labels where more than one aside exists.',
      'Split handles are focusable separators (role="separator") resizable with arrow keys.',
    ],
    examples: {
      do: [
        'Settings → settings-nav preset with section nav in the start aside and the form in main.',
        'Record editor → editor-rail preset with the inspector rail in the end aside.',
      ],
      dont: [
        'A feature-local div shell that reimplements header, aside and footer with custom flex classes.',
        'Fill height inside a page that scrolls, leaving a collapsed zero-height main region.',
      ],
    },
    evidence: ['fluent-components', 'material-components', 'apple-hig-components', 'wcag-22'],
  },
  {
    componentId: 'client-component',
    useWhen: [
      'Wrapping every client component with the base host that sets the smallest viewport keeping the full layout (UiClientComponent minViewport).',
      'Deciding what happens below that viewport: continue with adapted behavior, hide, or show the Desktop only placeholder (belowMin).',
    ],
    avoidWhen: [
      { when: 'Hiding a widget on small screens with per-widget CSS display hacks — set minViewport and belowMin on UiClientComponent instead.' },
      { when: 'A second hard-coded DesktopOnlyGate inside a page that already uses UiClientComponent.' },
      { when: 'Arranging page regions; the host decides viewport behavior, not layout.', instead: 'component-layout' },
    ],
    states: ['empty', 'phone', 'rtl'],
    ux: [
      'Default to minViewport always (continue) and let the inner layout compact; use the placeholder only when the task truly cannot work on a small screen.',
      'The Desktop only placeholder says what the user can do instead and offers a recovery action (open on desktop, go back).',
      'Hide is only for decorative or optional widgets whose absence does not block a task.',
    ],
    look: [
      'The placeholder uses the SectionEmptyState look: 20px slate icon, 16px semibold title, 14px message, one secondary action.',
      'The host adds no chrome of its own — no border, padding or background around the wrapped component.',
    ],
    accessibility: [
      'The placeholder title is a heading and its recovery action is a real button or link.',
      'Hidden components are removed from the accessibility tree, not just made invisible.',
    ],
    examples: {
      do: [
        'Package page → Gantt widget with minViewport desktop and the Desktop only placeholder offering "Open list view".',
        'Portal dashboard → stat widgets with minViewport always that compact to one column on phone.',
      ],
      dont: [
        'A chart wrapped in "hidden md:block" so phone users see nothing and no message.',
        'Showing the Desktop only placeholder for a form that could simply stack.',
      ],
    },
    evidence: ['wcag-22', 'apple-hig-components', 'material-components', 'nngroup-heuristics'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
