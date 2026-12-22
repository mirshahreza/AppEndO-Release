import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/**
 * Usage cards — Data display family (grid, tree grid, CRUD Set, record form, chart, board,
 * timeline, spreadsheet, map, codes, media). Canonical prose: ui-grid.md, crud-set.md,
 * ui-inspector-rail.md, ui-design-system.md §8.
 */
export const DATA_DISPLAY_USAGE_CARDS = [
  {
    componentId: 'grid',
    useWhen: [
      'Tabular data that the operator scans, sorts, filters or compares across rows: AppTableGrid with column definitions.',
      'More than ~20 records with comparable columns (logs, functions, users, record events) – a table, not a card grid.',
      'An embedded list inside a dialog, editor or property panel: AppTableGrid with chrome="hero"; page lists keep chrome="classic".',
      'Rows that need inline row actions, single or multiple selection, or server-side paging and sort.',
    ],
    avoidWhen: [
      { when: 'A full list page with create, edit, delete and export dialogs – do not hand-build toolbar plus grid plus dialogs.', instead: 'crud-set' },
      { when: 'Rows that have parents and children the operator expands.', instead: 'treegrid' },
      { when: 'A few rich, visual items (about 20 or fewer, images or status at a glance) with only a title and 1–3 attributes.', instead: 'responsive-card-grid' },
      { when: 'The operator must type into cells and use formulas like a spreadsheet.', instead: 'spreadsheet' },
      { when: 'A non-tabular layout dressed up as a table to align label and value pairs.', instead: 'description-list' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'loading', 'empty', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'The grid host sits flush under the page toolbar with zero gap, and only the row body scrolls under a sticky header.',
      'Initial load shows AppTableGridRouteLoading (portal logo and orbit ring); no visible loading text in the grid body.',
      'An empty result shows SectionEmptyState with the next action, and a failed load shows QueryErrorPanel with Retry – never a blank body.',
      'Sort and filter are per column through useGridQueryState; filter popovers are draft-then-apply and portal to the body so they are never clipped.',
      'Show at most maxVisibleActions (default 3) inline row icons; the rest collapse into a More menu, and unavailable actions stay visible but disabled.',
      'Paging footer GridPagingFooter owns page size (default 50) and sort; list prefs persist in browser storage only, never the current page number.',
      'With presentation="auto", phone shows one card per row and tablet two; keep presentation="table" only when compact screens must compare many columns.',
    ],
    look: [
      'Cells are 14px regular body text; identifiers (table names, slugs, keys) use the 12px mono identifier role.',
      'Dates are center-aligned YYYY-MM-DD, booleans are an emerald Check or rose X icon, and null shows a single dash.',
      'The table surface, header band and rows stay neutral slate; accent appears only on the focus ring, selected-row indicator and checked checkboxes.',
      'Row action icons use small Tier 2 hues by meaning (View cyan, Edit indigo, Delete rose) on a neutral cell, never a filled row.',
      'Card presentation uses one card per row on phone with the standard card chrome (border, radius rounded-lg, gap) – no flat stacked rows.',
    ],
    accessibility: [
      'The grid has an accessible name from the page title or aria-label, and sort state is exposed with aria-sort on the header.',
      'Arrow keys move between cells when cells are interactive (WAI-ARIA grid pattern); editable cells are reachable and operable by keyboard.',
      'Sort and filter header icons carry a title and aria-label that say "(client-side)" or "(server-side)".',
      'Row action targets are at least 20px with spacing, and 32px in card footers, to meet the WCAG 2.2 target size.',
    ],
    examples: {
      do: [
        'Server Functions lists 800+ functions in AppTableGrid with search, sort and paging.',
        'Logs page shows a sticky-header grid with a ListFilterSummaryBand only while a filter is active.',
      ],
      dont: [
        'Showing hundreds of records as a wall of cards because cards look nicer.',
        'A grid with a gap or padding between the toolbar and the header band.',
        'Translated "Loading…" text centered in the grid body.',
      ],
    },
    evidence: ['carbon-data-table', 'wai-aria-apg-grid', 'react-aria-table', 'nngroup-cards', 'wcag-target-size'],
  },
  {
    componentId: 'treegrid',
    useWhen: [
      'Hierarchical records the operator expands and collapses in place: menus, categories, org units, page trees.',
      'A hierarchy that also needs aligned columns (status, dates, row actions) beside each node: pattern="treegrid".',
      'A navigation-only hierarchy with no columns: pattern="navigation-tree".',
    ],
    avoidWhen: [
      { when: 'Flat records with no parent and child relation.', instead: 'grid' },
      { when: 'Picking one node from a hierarchy inside a form.', instead: 'tree-select' },
      { when: 'A plain read-only hierarchy without columns or row actions.', instead: 'tree-view' },
      { when: 'Route-only trees such as the admin sidebar menu.', instead: 'sidebar-menu' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'loading', 'empty', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'Right arrow expands a node or moves to its first child, Left arrow collapses or moves to the parent; RTL swaps the two keys.',
      'Expand controls are real buttons with a chevron, never a click on the whole row that also opens the record.',
      'Reordering and moving nodes always have a keyboard and menu path (Move up, Move down, Move to…), not drag only.',
      'Product trees are not paged by default; turn paging on only for very large trees and say so in the footer.',
      'On phone the tree renders stacked rows that keep indentation guides and row actions.',
    ],
    look: [
      'Indent each level by a fixed step with optional neutral guide lines; never color levels differently.',
      'Node labels 14px regular, chevrons 14px slate icons; selected node uses the accent indicator, the row fill stays neutral.',
      'Node-kind icons may use a Tier 2 hue when the icon is the category, at icon size only.',
    ],
    accessibility: [
      'Use role="treegrid" with aria-level, aria-expanded and aria-setsize on rows (or role="tree" for the navigation pattern).',
      'Expanded state is shown by the chevron direction and aria-expanded, not by color alone.',
      'Chevron targets are at least 24×24 px including padding.',
    ],
    examples: {
      do: [
        'Package menu editor shows the menu as a tree grid with Move up and Move down row actions.',
        'Org units tree with Status and Members columns beside each node.',
      ],
      dont: [
        'A flat list of 40 tables rendered as a tree with one level.',
        'Drag-only reordering with no keyboard alternative.',
      ],
    },
    evidence: ['wai-aria-apg-tree-view', 'wai-aria-apg-grid', 'fluent-tree', 'wcag-target-size'],
  },
  {
    componentId: 'crud-set',
    useWhen: [
      'A Users-like list page backed by one list API plus optional create, edit, purpose patch, delete and export: one CrudSet with a CrudSetSpec.',
      'More than ~20 comparable records that need search, filters and paging – CrudSet with the grid body.',
      'Records that move through status columns: CrudSet with listBody kanban; records with coordinates: listBody map.',
      'Hierarchical admin lists: CrudSet with listBody tree-grid.',
    ],
    avoidWhen: [
      { when: 'A hand-written page that rebuilds toolbar, grid and dialogs in parallel to CrudSet – generate one CrudSet instead.' },
      { when: 'A standalone record form with no list around it.', instead: 'edit-view' },
      { when: 'A read-only embedded table with no create, edit or delete.', instead: 'grid' },
      { when: 'An empty free-form canvas or dashboard that is not the list plus dialogs pattern.', instead: 'dashboard-canvas' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'loading', 'empty', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'Toolbar keeps filters at the start and actions at the end; when every toolbar piece is off, the toolbar is omitted.',
      'Missing APIs omit their chrome – never render a dead Create, Edit or Delete button.',
      'Columns are operator-chosen and minimal; do not dump every API field into columns or the filter bar.',
      'Create is ToolbarCreateControl: Plus + "New" (or the entity name) from lg and an icon-only Plus below lg; two or more creates become one Plus "New" menu named after each create API.',
      'Selecting rows swaps the toolbar actions for a batch bar with the selected count, labeled bulk actions and Clear selection.',
      'Form patches read one record, edit only accepted fields, confirm in the footer and then refresh the list.',
      'Delete shows the record read-only in a confirm dialog with a rose confirm button that names the item, then refreshes the list.',
      'Export opens a dialog with column chips, file name and format, and always exports the full queried set, not the visible page.',
    ],
    look: [
      'Chrome matches the Users gold (UsersPageView, UserFilterToolbar, UserTableGrid): one filled Create action, every other toolbar action neutral.',
      'Grid body follows the grid card: neutral surfaces, 14px cells, flush header under the toolbar.',
      'Selection toggles in export use mild emerald with Check for selected and slate with X for unselected, the same in every include or exclude wrap.',
    ],
    accessibility: [
      'Icon-only toolbar actions (Create, Refresh, Export) carry an aria-label and tooltip naming the action and the object.',
      'Dialogs opened from rows return focus to the row action that opened them on close.',
      'Kanban and map bodies keep a keyboard path to every record (card actions, fallback list).',
    ],
    examples: {
      do: [
        'Package Customers page is one CrudSet with search, a Status filter, Create, Edit and Delete.',
        'Orders board uses CrudSet listBody kanban with statusColumns Open, Approved and Shipped.',
      ],
      dont: [
        'A generated page that pastes its own toolbar, AppTableGrid and three modals next to each other.',
        'A list with 25 columns because the API returned 25 fields.',
      ],
    },
    evidence: ['carbon-data-table', 'nngroup-heuristics', 'wai-aria-apg-dialog', 'nngroup-modal-dialogs'],
  },
  {
    componentId: 'edit-view',
    useWhen: [
      'The create, edit or view body of a record inside a CrudSet dialog: RecordForm with mode create, edit or view.',
      'Main fields in the form body plus checkboxes and other side-placed columns in the RecordForm side panel.',
      'A read-only record view (mode view) with no submit button.',
    ],
    avoidWhen: [
      { when: 'A list page of records.', instead: 'crud-set' },
      { when: 'A modal shell that holds no record fields (a message or acknowledgment).', instead: 'dialog' },
      { when: 'Read-only metadata beside a nested editor page – use the inspector rail from ui-inspector-rail.md, not a RecordForm side panel.' },
      { when: 'A hand-written form that bypasses RecordForm for a CRUD record.', instead: 'create-edit' },
    ],
    states: ['focus', 'disabled', 'read-only', 'invalid', 'loading', 'error', 'phone', 'rtl'],
    ux: [
      'Each field appears once; never wrap a field in a second section whose title repeats the field label.',
      'Checkboxes and switches go to the side panel or sit inline with their label, never stacked under a FormField label.',
      'Dialogs with more than four fields open wider; long or dependent steps move to a wizard instead of one giant form.',
      'View mode is read-only with no submit; edit mode validates on submit and keeps the dialog open with field errors.',
      'Tab order runs through the fields only, main column first, then the side panel.',
      'Read-only metadata beside a nested editor page belongs in the inspector rail (370px default, ghost resize 280–560), not in this form.',
      'On phone the side panel stacks below the main fields.',
    ],
    look: [
      'Side panel uses the inspector wash (3.5% accent into accent-soft) and a ghost splitter, unboxed and flush, never a saturated slab.',
      'Field labels 14px regular, field values 14px semibold; section headers use the neutral slate ink bar.',
      'Side panel placement follows the theme direction (start or end), using logical borders (border-s), never border-l or border-r.',
    ],
    accessibility: [
      'Every field has a visible label tied to its control, and errors are announced and linked with aria-describedby.',
      'Focus starts on the first editable field when the dialog opens and returns to the opener when it closes.',
      'Read-only values remain selectable and readable with AA contrast, not greyed below 4.5:1.',
    ],
    examples: {
      do: [
        'Edit customer dialog with name and address in the body and Active, VIP checkboxes in the side panel.',
        'Nested editor page with the Idea Foundry inspector rail for created and updated stamps beside the working body.',
      ],
      dont: [
        'An "Email" section header above a single field labeled "Email".',
        'A checkbox drawn under a separate FormField label with empty space beside it.',
      ],
    },
    evidence: ['nngroup-modal-dialogs', 'wai-aria-apg-dialog', 'fluent-components', 'wcag-22'],
  },
  {
    componentId: 'chart',
    useWhen: [
      'A trend over time: line chart (UiLineChart, purpose trend).',
      'Comparing values across categories: bar chart (UiBarChart, purpose comparison).',
      'Share of a whole with at most 5 parts: pie or donut (UiPieChart, purpose part-to-whole).',
      'A compact trend inside a stat tile or table cell: UiSparkline; a single value against a target: UiChartGauge.',
      'Distributions, relationships or custom ECharts options beyond the templates: UiAdvancedChart.',
    ],
    avoidWhen: [
      { when: 'The operator needs exact values or lookup by row – show a table.', instead: 'grid' },
      { when: 'Share of a whole with more than 5 parts – use a sorted bar chart, not a pie with many slices.' },
      { when: 'A single KPI with its change versus last period.', instead: 'stat-trend' },
      { when: 'A line chart for unordered categories, or a pie for a trend – the purpose and type do not match.' },
    ],
    states: ['hover', 'focus', 'loading', 'empty', 'error', 'phone', 'rtl'],
    ux: [
      'Pick the type from the analytical purpose first (trend → line, compare → bar, part-to-whole ≤ 5 → pie or donut, exact values → table).',
      'Every chart has a title or takeaway that states what it shows, plus units on the value axis.',
      'Tooltips show the exact value and series name; legends appear only when there is more than one series.',
      'Empty data shows SectionEmptyState in the chart frame, not an empty axis grid.',
      'On phone, reduce tick density and move the legend below the plot; never scroll the chart sideways.',
      'In RTL the category axis for time keeps chronological order, and labels follow the culture direction.',
    ],
    look: [
      'Series use the Tier 2 categorical hues in a fixed order; charts never use the accent as a data color.',
      'Status-meaning series use the fixed status colors (emerald, amber, red, cyan), never the accent.',
      'Chart sits on a neutral card (rounded-lg); axis labels and ticks are 12px slate, titles 16px semibold.',
      'Grid lines are light neutral and few; no 3D, gradients or shadows on bars or slices.',
    ],
    accessibility: [
      'Every chart has an accessible alternative: aria description with the takeaway plus a data table on demand.',
      'Series are distinguished by more than color – direct labels, markers, dash patterns or order.',
      'Text and mark contrast meet WCAG AA against the card surface.',
    ],
    examples: {
      do: [
        'Dashboard "Requests per day" as a line chart with a one-line takeaway.',
        'Orders by channel as a sorted horizontal bar chart.',
      ],
      dont: [
        'A pie chart with 11 slices of package usage.',
        'Chart series painted in the portal accent color.',
      ],
    },
    evidence: ['apache-echarts', 'carbon-components', 'wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'kanban',
    useWhen: [
      'Records that move through a small set of status columns where flow matters more than exact values: UiKanbanBoard.',
      'A CrudSet board body (listBody kanban) where dragging a card PATCHes its status field.',
      'Work items with WIP limits or swimlanes the team scans at a glance.',
    ],
    avoidWhen: [
      { when: 'Large datasets where the operator compares exact values across many records.', instead: 'grid' },
      { when: 'Phone-first lists where columns side by side do not fit.', instead: 'grid' },
      { when: 'Ordering a single list without status columns.', instead: 'sortable-list' },
      { when: 'Steps of a single process the user walks through once.', instead: 'stepper' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'loading', 'empty', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'Every drag has an equivalent keyboard and menu action (Move to column…) – never drag only.',
      'A failed move returns the card to its column and shows an error toast; never fail silently.',
      'Card click opens the record edit dialog when a content patch exists.',
      'Empty columns keep their header and show a short empty hint, so drop targets stay visible.',
      'On phone show one column at a time with a column switcher, not a squeezed multi-column board.',
      'In RTL the column order follows the reading direction (first status at the start edge).',
    ],
    look: [
      'Columns and cards are neutral surfaces; status meaning goes on the column header badge or card chip, not the card fill.',
      'Card title 14px semibold, meta 12px slate; cards use rounded-lg and SHADOW_RAISED, columns sit on a muted well.',
      'Column header counts and WIP limits are 12px badges; an exceeded limit uses amber, not the accent.',
    ],
    accessibility: [
      'Columns are labeled groups and cards are focusable with a name that includes the title and current column.',
      'Moves are announced through a live region ("Moved to Approved").',
      'Drag handles and card action targets are at least 24×24 px.',
    ],
    examples: {
      do: [
        'Support tickets board with Open, In progress and Done columns and a Move to menu on each card.',
        'Package orders board with an amber WIP badge when In review exceeds its limit.',
      ],
      dont: [
        'A 600-row price list shown as a board.',
        'Cards tinted green or red by status.',
      ],
    },
    evidence: ['react-aria-kanban', 'wai-aria-apg-grid', 'wcag-target-size'],
  },
  {
    componentId: 'record-subject-timeline',
    useWhen: [
      'Append-only history of one record (created, changed, status moved, comment) from base_record_events: RecordSubjectTimelineSpine with RecordSubjectTimelineRecordEventCard.',
      'A History icon in a row or editor that opens the record history: RecordEventHistoryIcon and RecordEventHistoryDialog.',
      'Newest-first or oldest-first reading of one subject, with RecordSubjectTimelineSortToggle.',
    ],
    avoidWhen: [
      { when: 'Cross-record audit queries or HTTP and auth logs that need filtering and paging.', instead: 'grid' },
      { when: 'A generic dated list of milestones that are not record events.', instead: 'timeline' },
      { when: 'Planned work with durations and dependencies.', instead: 'gantt' },
    ],
    states: ['hover', 'focus', 'loading', 'empty', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'Use the same History icon and the same title on every surface that opens a record history.',
      'Year dividers break long histories; each event card shows who, when, what changed and the change reason when present.',
      'Empty history says that no events were recorded for this record yet, not a generic "No data".',
      'On phone the alternating spine collapses to a single side with cards at full width.',
      'In RTL the spine mirrors and alternating sides swap with the reading direction.',
    ],
    look: [
      'Spine and cards are neutral; event-kind meaning goes on the small node icon (Tier 2) or a status badge, not the card fill.',
      'Event title 14px semibold, timestamps and actor 12px slate, field names in the 12px mono identifier role.',
      'Cards use rounded-lg and SHADOW_RAISED; year dividers are 12px eyebrow text on the spine.',
    ],
    accessibility: [
      'The timeline is an ordered list with each event as a list item that has a readable date and actor.',
      'The History icon has an accessible name such as "History of <record>" and opens a dialog that traps and returns focus.',
      'Change kinds are distinguishable by icon and text, not by color alone.',
    ],
    examples: {
      do: [
        'Customer edit dialog with a History icon that opens the record timeline newest first.',
        'Contract page showing status changes with the change reason on each card.',
      ],
      dont: [
        'A new per-entity history table rendered as a grid inside the editor.',
        'A different clock icon and title for history on each package page.',
      ],
    },
    evidence: ['carbon-components', 'material-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'spreadsheet',
    useWhen: [
      'The operator edits cells, uses formulas or works across several sheets like Excel: UiSpreadsheet.',
      'Bulk entry or paste of tabular values that are then imported or saved as a spreadsheet file.',
    ],
    avoidWhen: [
      { when: 'A read-only list or a list with row-level actions and no cell formulas.', instead: 'grid' },
      { when: 'Editing a single record with validation per field.', instead: 'edit-view' },
      { when: 'Using the raw FortuneSheet host directly instead of UiSpreadsheet.' },
    ],
    states: ['focus', 'selected', 'read-only', 'loading', 'error', 'overflow', 'phone'],
    ux: [
      'If FortuneSheet fails to load, show an error panel with Retry in the spreadsheet frame – never block the whole page.',
      'Expose only the curated toolbar items and context menus the task needs; hide unrelated spreadsheet chrome.',
      'Save and import are explicit actions outside the grid, with a toast on success and a persistent error on failure.',
      'On phone the spreadsheet is view-first; editing large ranges is a desktop task and the page says so.',
    ],
    look: [
      'The spreadsheet frame is a neutral bordered surface (rounded-lg) that fills its host height; no tinted sheet background.',
      'Surrounding toolbar follows the page rules: one filled primary action (Save), everything else neutral.',
    ],
    accessibility: [
      'The spreadsheet host has an accessible name, and keyboard cell navigation and formula bar entry work without a mouse.',
      'Provide a downloadable or grid alternative for users who cannot operate the canvas-based spreadsheet.',
    ],
    examples: {
      do: [
        'Price list import screen where the operator pastes rows into UiSpreadsheet and clicks Import.',
      ],
      dont: [
        'A Users list rendered as a spreadsheet so people can "edit inline".',
      ],
    },
    evidence: ['fortune-sheet', 'wai-aria-apg-grid', 'wcag-22'],
  },
  {
    componentId: 'map',
    useWhen: [
      'Records whose location matters to the task (branches, deliveries, assets): pins on a tiled map with UiMapPin.',
      'A value per region where geography helps comparison: choropleth with UiMapChoropleth.',
      'A CrudSet body with latitude and longitude fields (listBody map).',
    ],
    avoidWhen: [
      { when: 'Coordinates that are only data and do not need geography – list them in a table.', instead: 'grid' },
      { when: 'Exact regional values the operator must compare precisely – add or use a table or bar chart.', instead: 'chart' },
    ],
    states: ['hover', 'focus', 'selected', 'loading', 'empty', 'error', 'phone', 'rtl'],
    ux: [
      'Always provide the fallback list of the same records; if Leaflet or tiles fail, show the list instead of blocking the page.',
      'Cluster dense pins; selecting a pin or list row highlights the other and opens the record summary.',
      'Fit bounds to the data on load and keep zoom controls; do not trap page scroll inside the map on phone.',
      'Empty results show an empty state over the map frame, not a blank world map.',
    ],
    look: [
      'Pins use one neutral or Tier 2 marker style; status meaning uses the fixed status colors plus an icon, never the accent.',
      'Choropleth uses a single sequential ramp with a legend; region borders stay thin and neutral.',
      'The map frame is a neutral rounded-lg surface that fills its host.',
    ],
    accessibility: [
      'Every pin and region is reachable from the keyboard through the fallback list, with a name and value.',
      'Regions are distinguishable by more than color – legend steps, labels or patterns.',
      'Map controls are at least 24×24 px and labeled.',
    ],
    examples: {
      do: [
        'Branches page shows pins with clustering and a synced list beside the map.',
      ],
      dont: [
        'A map of 3 offices when a list with addresses is enough.',
        'Region status shown only by red and green fills.',
      ],
    },
    evidence: ['carbon-components', 'wcag-22', 'wcag-target-size'],
  },
  {
    componentId: 'codes',
    useWhen: [
      'A value meant to be scanned by a phone or scanner: QR code (UiQrCode) for URLs and text, linear barcode (UiBarcode) for SKUs and IDs.',
      'Printable labels, tickets or receipts where the code sits with human-readable text.',
    ],
    avoidWhen: [
      { when: 'Reading a code from the camera.', instead: 'code-scanner' },
      { when: 'Decorative marks or patterns that are not meant to scan.' },
      { when: 'Sharing a short value that people will type – show copyable text.', instead: 'snippet' },
    ],
    states: ['loading', 'empty', 'error', 'phone'],
    ux: [
      'An empty value shows a placeholder frame with a hint, never a broken or blank graphic.',
      'Invalid payloads for the chosen barcode format show an inline error to the operator instead of a silent blank.',
      'Offer Download (PNG or SVG) when the code is meant for print, and show the encoded value as text under it.',
    ],
    look: [
      'Codes render black on white with a quiet zone; never tint the modules with the accent or place them on a colored surface.',
      'Human-readable text under a barcode uses 12px mono identifier style.',
    ],
    accessibility: [
      'The code image has an accessible name stating what it encodes, and the value is also available as text.',
      'Size the code so it scans at the expected distance; do not shrink QR codes below roughly 120px on screen.',
    ],
    examples: {
      do: [
        'Event ticket page with a QR code and the ticket number printed below it.',
      ],
      dont: [
        'A QR code in brand colors on a gradient card.',
      ],
    },
    evidence: ['wcag-22', 'material-components'],
  },
  {
    componentId: 'media-players',
    useWhen: [
      'Playing a video with poster, captions and speed: UiVideoPlayer.',
      'Playing audio such as call recordings or voice notes, optionally with a waveform: UiAudioPlayer.',
    ],
    avoidWhen: [
      { when: 'Decorative background motion that carries no content.', instead: 'creative-scenes' },
      { when: 'A gallery of still images.', instead: 'carousel' },
      { when: 'Previewing a PDF or office document.', instead: 'document-viewer' },
    ],
    states: ['focus', 'loading', 'error', 'phone', 'rtl'],
    ux: [
      'Never autoplay with sound; autoplay is allowed only muted and only where the user expects it.',
      'Spoken video ships captions, and audio with speech offers a transcript.',
      'A failed source shows an error with Retry in the player frame, not a frozen black box.',
      'Controls stay usable on phone (full-width bar, large scrubber) and keep the media itself in LTR timeline order inside RTL pages.',
    ],
    look: [
      'Player frame is neutral (dark well for video, neutral card for audio) with rounded-lg; the progress fill may use the accent.',
      'Control icons are 16px slate or white Lucide glyphs; time readouts are 12px tabular digits.',
    ],
    accessibility: [
      'Every control is a labeled button reachable by keyboard (Space play or pause, arrows seek).',
      'Captions toggle and speed are available without a mouse, and control targets are at least 24×24 px.',
    ],
    examples: {
      do: [
        'Call log row opens a dialog with UiAudioPlayer and the call transcript.',
      ],
      dont: [
        'A product video that starts playing with sound when the page opens.',
      ],
    },
    evidence: ['wcag-22', 'wcag-animation-interactions', 'material-components'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
