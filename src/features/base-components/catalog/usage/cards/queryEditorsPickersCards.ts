import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/**
 * Usage cards — Query & relations, Editors and Pickers families (where builder, relations,
 * Markdown and HTML editors, color / variable color / gradient / border & shadow pickers).
 */
export const QUERY_EDITORS_PICKERS_USAGE_CARDS = [
  {
    componentId: 'where-builder',
    useWhen: [
      'Authoring nested AND/OR filter predicates as a query-builder tree with a group combinator, condition rows and nested groups (UiWhereBuilder).',
      'Saved filters, record policy scopes or Data API conditions where non-developers must build boolean logic over typed columns and context values.',
    ],
    avoidWhen: [
      { when: 'Simple field-by-field filtering on a list page where every condition is AND.', instead: 'filter-bar' },
      { when: 'Authoring conditions in a tree grid with AND/OR repeated on every child row.', instead: 'treegrid' },
      { when: 'Freeform SQL or JavaScript typed by hand for a boolean filter.', instead: 'code-editor' },
    ],
    states: ['focus', 'disabled', 'invalid', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'The AND/OR combinator appears once on the group header, never repeated on each child row.',
      'Each condition row reads left to right as field, operator, value; the value control follows the field type (date picker for dates, select for enums).',
      'An empty builder shows one "Add condition" action and a short line explaining that no condition matches every record.',
      'Incomplete rows are marked invalid inline and block Save; the SQL preview updates only from valid rows.',
      'Rows can be reordered by drag and by keyboard (move up and down actions), and nested groups are added from the group header.',
      'On phone, condition rows stack field, operator and value vertically inside the group.',
      'Field and operator labels stay translated, while column identifiers and the SQL preview render in an LTR mono block in RTL.',
    ],
    look: [
      'Groups are neutral with a 1px slate rail or box; nesting is shown by indentation and tree lines, not by different hue fills.',
      'Combinator is a small segmented control whose selected option uses the accent; row controls are size sm.',
      'Identifiers and the SQL preview use 12px font-mono; labels 14px regular.',
    ],
    accessibility: [
      'Groups are labelled ("All of these conditions", "Any of these conditions") so the combinator is announced, not only shown.',
      'Each row\'s controls have accessible names including the row position ("Condition 2 field").',
      'Remove and reorder icon buttons have aria-labels and 24×24 px targets.',
    ],
    examples: {
      do: [
        'Record Policy → scope builder: status equals Active AND (owner is current user OR team is my team).',
        'Data Studio → Data API filter with a nested group and a live SQL preview.',
      ],
      dont: [
        'A textarea asking admins to type a WHERE clause for a saved filter.',
        'A condition list with an AND/OR dropdown on every single row.',
      ],
    },
    evidence: ['wai-aria-apg-tree-view', 'carbon-components', 'nngroup-heuristics', 'wcag-target-size'],
  },
  {
    componentId: 'relations',
    useWhen: [
      'Binding a record field to related records by relation kind (belongsTo, hasOne, hasMany, belongsToMany) and cardinality, with the widget that fits (RelationLookupControl, RelationTagsControl, RelationRelatedGridControl and siblings).',
      'Choosing a related record from a large server-side set with lookup search, or managing child records inline with create, edit and reorder.',
    ],
    avoidWhen: [
      { when: 'Plain scalar choice from a fixed list with no related-record semantics.', instead: 'selection-fields' },
      { when: 'Assigning many records between two lists in bulk.', instead: 'transfer-list' },
      { when: 'Allowing multiple selection on a single-cardinality (belongsTo) relation — the widget must match the cardinality.' },
    ],
    states: ['focus', 'read-only', 'disabled', 'invalid', 'loading', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Pick the widget from the relation kind: lookup or select for belongsTo, tags or checkbox list for few belongsToMany, related grid for hasMany.',
      'Lookups search the server as the user types and show the record title plus one identifying detail, never a raw id.',
      'Limits (at least one, at most five) are stated in the helper text and enforced with inline errors.',
      'An empty relation shows a one-line empty state with an Add action when inline create is allowed.',
      'Read-only relations render the related titles as links to the record, not disabled inputs.',
      'On phone, related grids become stacked lists and lookups open full-width.',
    ],
    look: [
      'Relation controls use the same field size, label (14px regular) and value (14px semibold) as other form fields.',
      'Related-record tags are neutral chips with rounded-sm; no per-record hue colors.',
      'Inline child grids use the standard bordered rounded-lg data host, not a tinted card.',
    ],
    accessibility: [
      'Lookups follow the combobox pattern with an accessible name from the field label and announced result counts.',
      'Removing a related record from tags or lists is possible with the keyboard and announces the removal.',
    ],
    examples: {
      do: [
        'Order form → Customer as a belongsTo lookup that searches by name and shows the customer code.',
        'Project editor → Members as a belongsToMany tag control limited to five people.',
      ],
      dont: [
        'A select listing 5,000 customer ids loaded all at once.',
        'A belongsTo Country field that lets the user pick three countries.',
      ],
    },
    evidence: ['react-aria-combobox', 'wai-aria-apg-patterns', 'carbon-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'markdown-editor',
    useWhen: [
      'Editing Markdown text — notes, descriptions, help pages, release notes — with a bounded toolbar and edit, preview or split modes (MarkdownEditDialog for long content).',
      'Formatted text where headings, lists, links and code are enough and the stored value should stay portable plain Markdown.',
    ],
    avoidWhen: [
      { when: 'Rich layout that needs visual HTML authoring, tables with styling or embedded media layout.', instead: 'html-editor' },
      { when: 'Plain unformatted text such as a short description or note.', instead: 'text-fields' },
      { when: 'Source code, JSON or SQL that needs syntax highlighting and validation.', instead: 'code-editor' },
    ],
    states: ['focus', 'read-only', 'invalid', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Expose only the capabilities the field needs (links, code, images, tables); the minimal toolbar is the default for short fields.',
      'The preview is always sanitized HTML; scripts and inline event handlers never render.',
      'Text direction is auto per paragraph for Persian and Arabic, while code blocks always stay LTR.',
      'Long content opens in MarkdownEditDialog at size maximized; the inline editor grows to a bounded height then scrolls.',
      'Unsaved changes are guarded on close, and the empty state shows a placeholder describing what to write.',
      'On phone, split mode is unavailable and the user toggles between edit and preview.',
    ],
    look: [
      'Toolbar uses icon-sm slate buttons with active formatting shown by the pressed accent state only.',
      'Editor body is white with a 1px slate border and rounded-md like other fields; the focus border uses the accent.',
      'Preview typography follows the ramp: headings at 20px and 16px, body 14px, code 12px mono.',
    ],
    accessibility: [
      'The editor has an accessible name from its field label, and toolbar buttons have aria-labels with shortcuts.',
      'Mode switches (edit, preview, split) are a labelled segmented control or tabs reachable by keyboard.',
    ],
    examples: {
      do: [
        'Package editor → release notes in a Markdown editor with links and code, opening maximized for long text.',
        'Idea Foundry → idea description with a minimal toolbar and auto direction for Persian text.',
      ],
      dont: [
        'A Markdown preview that renders a pasted script tag.',
        'A full toolbar with images and tables on a one-line summary field.',
      ],
    },
    evidence: ['fluent-components', 'material-components', 'wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'html-editor',
    useWhen: [
      'Authoring sanitized HTML with visual, source, split and preview modes (HtmlEditor, HtmlEditDialog), such as email templates or portal content blocks.',
      'Content that needs layout control Markdown cannot express, checked in a device preview before saving.',
    ],
    avoidWhen: [
      { when: 'Plain text with no formatting.', instead: 'text-fields' },
      { when: 'Notes or descriptions that only need headings, lists, links and code.', instead: 'markdown-editor' },
      { when: 'Arbitrary scripts or application code.', instead: 'code-editor' },
    ],
    states: ['focus', 'read-only', 'invalid', 'error', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'The saved value is always sanitized; authored scripts never execute in the editor or the preview.',
      'When sanitizing changes or blocks content, the editor says what was removed instead of changing it silently.',
      'Source mode shows diagnostics inline (unclosed tags, blocked attributes) next to the line, never hidden.',
      'Long editing opens in HtmlEditDialog at size maximized; the device preview switches between desktop, tablet and phone widths.',
      'Direction is auto, with a manual LTR or RTL override for Persian and Arabic templates; source code stays LTR.',
    ],
    look: [
      'Mode bar is a segmented control; the selected mode uses the accent and other modes stay slate.',
      'Source view uses 12px font-mono on white; visual view uses the 14px body ramp.',
      'Editor frame is white with a 1px slate border and rounded-md; status lines are 12px with status hues only for warnings and errors.',
    ],
    accessibility: [
      'The editable area has an accessible name from its label, and toolbar buttons expose aria-pressed for active formatting.',
      'Sanitize warnings and source errors are announced via a live region and are not shown by color alone.',
    ],
    examples: {
      do: [
        'Messaging → email template editor in visual mode with a phone preview and a "2 blocked attributes removed" notice.',
        'Portal page → content block edited in split mode with source diagnostics.',
      ],
      dont: [
        'An HTML editor that saves an onclick handler and runs it in the preview.',
        'Using the HTML editor for a one-line record title.',
      ],
    },
    evidence: ['fluent-components', 'material-components', 'wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'color-picker',
    useWhen: [
      'Picking a solid color value with spectrum, presets, optional alpha and a hex, rgb or hsl input (UiColorPicker).',
      'Data colors in package records or designer properties, such as a tag color or a chart series override.',
    ],
    avoidWhen: [
      { when: 'Choosing the Studio or portal accent — use AccentColorPicker in Appearance, which keeps contrast-safe stops.' },
      { when: 'A value that must reference a live CSS variable, not a literal color.', instead: 'variable-color-picker' },
      { when: 'A gradient made of several color stops.', instead: 'gradient-picker' },
      { when: 'Raw native color inputs without labels, or unlabeled swatch grids — always use UiColorPicker with a label.' },
    ],
    states: ['focus', 'disabled', 'read-only', 'invalid', 'phone', 'rtl'],
    ux: [
      'The text input accepts the shown format and validates on blur; invalid values keep the last good color and show an inline error.',
      'Presets come first for common choices; the spectrum is for fine tuning.',
      'Clearable pickers show an explicit "No color" option rather than an empty swatch.',
      'The eyedropper only appears where the browser supports it.',
      'On phone the popover variant opens as a bottom sheet with large preset swatches.',
    ],
    look: [
      'Swatches are rounded-sm squares (rounded-full only for the field preview dot) with a 1px slate border so white is visible.',
      'The picker surface is a neutral white popover, rounded-lg and SHADOW_FLOATING; the selected swatch shows a check and a focus-weight ring.',
      'Format input uses 12px font-mono for the value.',
    ],
    accessibility: [
      'Every swatch has an accessible name with the color name or value; the spectrum and sliders are keyboard adjustable with announced values.',
      'The chosen color is always also shown as text, never by color alone.',
    ],
    examples: {
      do: [
        'Tag editor → tag color with eight presets and a hex input.',
        'Chart properties → series color with alpha in the designer.',
      ],
      dont: [
        'A bare input type="color" with no label in a package form.',
        'Picking the Studio accent with UiColorPicker instead of AccentColorPicker.',
      ],
    },
    evidence: ['react-aria', 'material-components', 'wcag-22', 'wcag-target-size'],
  },
  {
    componentId: 'variable-color-picker',
    useWhen: [
      'Building a modern rgb() value that references a CSS variable (for example rgb(var(--app-accent-rgb) / 0.2)) or literal channels, with alpha and optional copy-ready CSS (UiVariableColorPicker).',
      'Theme Designer and shell tokens that must follow the active accent or a token at runtime.',
    ],
    avoidWhen: [
      { when: 'A plain hex color field that never references a variable.', instead: 'color-picker' },
      { when: 'Multi-stop gradients.', instead: 'gradient-picker' },
      { when: 'Pasting raw rgb() text without validation — the picker must parse and validate the value.' },
    ],
    states: ['focus', 'disabled', 'invalid', 'phone', 'rtl'],
    ux: [
      'The source selector makes clear whether the value is a CSS variable or literal channels; switching keeps alpha.',
      'Use literal RGB only where a live variable is not required; token-driven chrome must use the variable source.',
      'The CSS output is copy-ready and shown in an LTR mono block even in RTL locales.',
      'Invalid channel or variable input shows an inline error and does not overwrite the last valid value.',
    ],
    look: [
      'Compact layout by default; the preview chip sits on a checkerboard so alpha is visible.',
      'CSS output uses 12px font-mono on a slate-50 well with rounded-md.',
      'No accent decoration beyond focus rings and the selected source option.',
    ],
    accessibility: [
      'Alpha and channel sliders are labelled and keyboard adjustable with announced values.',
      'The copy button has an aria-label and announces success through a toast or live region.',
    ],
    examples: {
      do: [
        'Theme Designer → sidebar hover wash as rgb(var(--app-accent-rgb) / 0.08).',
        'Appearance → header texture color taken from a slate token with 20% alpha.',
      ],
      dont: [
        'Hard-coding #0D9488 for a wash that should follow the user\'s accent.',
        'A free text field for rgb() values with no validation.',
      ],
    },
    evidence: ['material-components', 'fluent-components', 'wcag-22'],
  },
  {
    componentId: 'gradient-picker',
    useWhen: [
      'Building linear or radial CSS gradients with a stop track, geometry controls and optional copy-ready output (UiGradientPicker).',
      'Theme atmosphere or portal hero backgrounds where an admin designs a gradient visually.',
    ],
    avoidWhen: [
      { when: 'A single solid color field.', instead: 'color-picker' },
      { when: 'A token color that must follow a CSS variable.', instead: 'variable-color-picker' },
      { when: 'Raw gradient CSS pasted into a text field without validation.' },
    ],
    states: ['focus', 'disabled', 'invalid', 'phone', 'rtl'],
    ux: [
      'A gradient always keeps at least two stops; the remove action is disabled at the minimum.',
      'Stops are added by clicking the track and moved by drag or arrow keys, with the position shown as a percentage.',
      'Reverse and type (linear, radial) are explicit controls; the angle accepts typed degrees.',
      'In RTL the stop track still maps 0% to the gradient start as defined by the CSS angle, and the copy output stays LTR.',
    ],
    look: [
      'The preview strip uses rounded-md with a 1px slate border; stop handles are small rounded-full markers with a white ring.',
      'Gradients are for theme surfaces and decoration only, never for status meaning or data cards.',
      'CSS output uses 12px font-mono in a slate-50 well.',
    ],
    accessibility: [
      'Each stop handle is a focusable slider with a label ("Stop 2, 40%, teal") and arrow-key movement.',
      'The selected stop is shown by ring and position text, not color alone.',
    ],
    examples: {
      do: [
        'Portal theme → login hero background built from two accent-family stops at 135 degrees.',
        'Theme Designer → loading splash radial with a whisper of accent.',
      ],
      dont: [
        'A green-to-red gradient used as the background of a status card.',
        'A textarea for "linear-gradient(...)" with no preview or validation.',
      ],
    },
    evidence: ['material-components', 'fluent-components', 'wcag-22'],
  },
  {
    componentId: 'border-shadow-picker',
    useWhen: [
      'Building border and layered box-shadow CSS with style, width, radius, offset dial and inset layers, plus optional copy-ready output (UiBorderShadowPicker).',
      'Designer or portal theme properties where an admin tunes a component\'s border and elevation visually.',
    ],
    avoidWhen: [
      { when: 'Studio and package UI code that should use the named radius and SHADOW_* elevation tokens instead of custom CSS.' },
      { when: 'Picking only a color for a border.', instead: 'color-picker' },
      { when: 'Raw border or shadow CSS pasted without validation.' },
    ],
    states: ['focus', 'disabled', 'invalid', 'phone', 'rtl'],
    ux: [
      'Offer the preset categories (card, subtle, elevated, outline, glow, brand, rounded, sharp) before manual layer editing.',
      'Each shadow layer can be added, reordered, toggled inset and removed, with a live preview on a neutral sample box.',
      'Offset dial and numeric inputs stay in sync; invalid values show inline errors and keep the last valid CSS.',
      'Horizontal offsets are physical CSS values; the preview and copy output stay LTR in RTL locales.',
    ],
    look: [
      'The preview sample is a white rounded-lg box on slate-50 so borders and shadows read clearly.',
      'Radius presets follow the role scale (2 · 4 · 6 · 8); custom values above 8px are flagged as off-scale.',
      'CSS output uses 12px font-mono in a slate-50 well; controls are size sm.',
    ],
    accessibility: [
      'The offset dial has numeric input equivalents with labels, so it is fully keyboard operable.',
      'Layer list items have accessible names ("Shadow layer 2, inset") and labelled remove buttons.',
    ],
    examples: {
      do: [
        'Component Designer → card style property with the "raised" preset and a 1px slate border.',
        'Portal theme → button elevation tuned with two shadow layers and a live preview.',
      ],
      dont: [
        'A Studio feature adding a custom 24px blur shadow instead of SHADOW_FLOATING.',
        'A free text box for box-shadow CSS with no preview.',
      ],
    },
    evidence: ['material-components', 'fluent-components', 'apple-hig-components', 'wcag-22'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
