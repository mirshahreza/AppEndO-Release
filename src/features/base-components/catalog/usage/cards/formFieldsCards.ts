import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/**
 * Usage cards — Form fields family.
 * GOLD SAMPLE: `choice-fields` is the reference card for tone, length and specificity.
 */
export const FORM_FIELDS_USAGE_CARDS = [
  {
    componentId: 'choice-fields',
    useWhen: [
      '2–5 mutually exclusive options the user should compare at a glance: radio group (UiRadioGroup).',
      'An on/off setting that takes effect immediately, with no Save button: switch (UiSwitch).',
      'An on/off or several independent choices saved together with the form: checkbox or checkbox list (UiCheckbox, UiCheckboxChoiceGroup).',
      'Exclusive options that each need a title plus a one-line description: option cards (UiOptionCardGroup).',
    ],
    avoidWhen: [
      { when: 'More than 5 exclusive options, or options that come from the server.', instead: 'selection-fields' },
      { when: 'Two to four short peer views or modes of the same content (List / Board).', instead: 'segmented-control' },
      { when: 'A switch inside a form that only applies on Save — use a checkbox instead.' },
      { when: 'A yes/no question whose answer must be explicit (no default) — use a two-option radio group, not one checkbox.' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'read-only', 'invalid', 'phone', 'rtl'],
    ux: [
      'Order options by frequency or natural order, never alphabetically by accident; put the safe default first.',
      'Radio groups always have one option selected unless the question needs an explicit answer.',
      'A switch label names the setting, not the state ("Email alerts", not "On"); never add "Enable" in front.',
      'Arrow keys move inside a radio group; Space toggles a checkbox or switch; the whole label row is clickable.',
      'On phone, stack options vertically; option cards become one column.',
    ],
    look: [
      'Checked and focus states use the accent (Tier 1), never HeroUI default blue.',
      'Labels 14px regular; option-card titles 14px semibold, descriptions 12px slate-500.',
      'Option cards show selection with border + light accent wash, not a filled disc; cards stay neutral at rest.',
      'Vertical gap 8px between options; inline layout only for 2–3 very short labels.',
    ],
    accessibility: [
      'Group has an accessible name (FormField label or aria-label on the group).',
      'Target size at least 24×24 px including the label row (WCAG 2.2 target size).',
      'Selected state is not shown by color alone — check mark, dot or border change too.',
    ],
    examples: {
      do: [
        'Settings → "Send weekly digest" as a switch that saves immediately with a toast.',
        'Create portal → layout choice as option cards with title and one-line description.',
      ],
      dont: [
        'A 12-item radio list of countries.',
        'A switch in a create dialog that only takes effect after "Create".',
      ],
    },
    evidence: ['nngroup-toggle-switch', 'wai-aria-apg-patterns', 'fluent-components', 'material-components', 'wcag-target-size'],
  },
  {
    componentId: 'search',
    useWhen: [
      'Collecting a free-text query that filters a list or grid, with clear, submit and pending behavior: ToolbarSearchInput in a page toolbar.',
      'Filtering a tree, palette or list inside a sidebar or panel: AppSearchBox as an edge-aligned bar.',
      'Searching server data where results arrive asynchronously and the field must show loading and no-results states.',
    ],
    avoidWhen: [
      { when: 'Picking one value from a short fixed option list — the user should see the options, not type to find them.', instead: 'selection-fields' },
      { when: 'Jumping to pages or running commands from anywhere in the app with a keyboard shortcut.', instead: 'command-palette' },
      { when: 'Building nested AND/OR conditions over several columns.', instead: 'where-builder' },
      { when: 'A search field that is really a labeled form value saved with the record.', instead: 'text-fields' },
    ],
    states: ['focus', 'disabled', 'loading', 'empty', 'phone', 'rtl'],
    ux: [
      'Debounce typing at 150–300 ms; never leave the debounce unbounded or fire a request on every keystroke.',
      'Show a clear action only when the field has text; clearing restores the unfiltered list and keeps focus in the field.',
      'Enter submits immediately and Escape clears; a shortcut badge is shown only when the shortcut really works.',
      'While results load, show a spinner inside the field instead of blanking the list; when nothing matches, the list shows a no-results empty state naming the query.',
      'Placeholder names what is searched ("Search tables"), never "Search…" alone and never a substitute for the accessible label.',
      'On phone the toolbar search takes the full row width; from md it is 150px and from xl 200px.',
    ],
    look: [
      'Toolbar search is size sm (h-8) to match every other toolbar control; panel search is a borderless input on an edge-aligned bar.',
      'Leading Search icon is slate h-3.5 w-3.5; the focus border uses the accent and nothing else on the field is colored.',
      'Query text is 14px; the field uses the control radius (rounded-md, 6px).',
    ],
    accessibility: [
      'The input has an accessible name (aria-label from a translation key) even when a placeholder is visible.',
      'Result counts and no-results changes are announced through a polite live region, not shown by color alone.',
      'The clear button has its own accessible name and a target of at least 24×24 px.',
    ],
    examples: {
      do: [
        'Users list → ToolbarSearchInput first in the filters cluster, filtering the grid by name and email.',
        'Server Functions sidebar → AppSearchBox filtering the function tree with a no-results line.',
      ],
      dont: [
        'A search box in front of a 4-item status filter that should be a select.',
        'A search field that only filters after clicking a separate "Go" button.',
      ],
    },
    evidence: ['nngroup-heuristics', 'wai-aria-apg-patterns', 'fluent-components', 'material-components'],
  },
  {
    componentId: 'text-fields',
    useWhen: [
      'Typed single-line values such as names, titles, emails or numbers inside FormField chrome: UiInput.',
      'Multi-line free text such as descriptions and notes: UiTextarea.',
      'Values with a fixed pattern (codes, card-like masks): DesignerMaskInputField.',
      'Passwords with strength feedback: UiInput type password with PasswordStrengthHints.',
      'A value with a fixed unit or prefix (currency, domain): UiInput with startContent or endContent.',
      'An image reference picked or uploaded inside a form: UiImageField or UiImageUploadField.',
    ],
    avoidWhen: [
      { when: 'Identifiers with their own grammar such as slugs or semantic versions.', instead: 'structured-fields' },
      { when: 'Picking from a known set of values the user should not have to type.', instead: 'selection-fields' },
      { when: 'Dates and times typed as free text.', instead: 'date-time' },
      { when: 'Formatted long-form content with headings, lists or links.', instead: 'markdown-editor' },
      { when: 'Source code, SQL or JSON bodies.', instead: 'code-editor' },
      { when: 'Phone numbers with a country code.', instead: 'phone-number' },
      { when: 'A raw input or textarea element, or a one-off wrapper that duplicates FormField chrome.' },
    ],
    states: ['hover', 'focus', 'disabled', 'read-only', 'invalid', 'phone', 'rtl'],
    ux: [
      'Every field sits in FormField with a visible label that names the value ("Display name"), in sentence case, never a placeholder used as the label.',
      'Validate on blur and on submit, not on every keystroke; the error message says how to fix the value, not just "Invalid".',
      'Hints describe format or limits before the user types; they go in the FormField hint slot, not in helper text inside the label.',
      'Keep autoDir on for human text so Persian and Arabic values render right-to-left; turn it off only for identifiers, URLs and code.',
      'Read-only values stay selectable and copyable; use read-only, not disabled, for values the user may not change but must read.',
      'Do not set isClearable on UiInput — the prop is not implemented.',
    ],
    look: [
      'Field label is 14px regular (TYPE_FIELD_LABEL_CLASS) and the value is 14px semibold slate-900, with exactly 2px between label and control.',
      'Controls use the control radius (rounded-md, 6px) and the size from heroFieldSize.ts; toolbar fields are size sm (h-8).',
      'Focus border uses the accent; invalid uses the status red border plus message; the field body stays neutral white.',
      'Textarea default height shows 3–4 lines and grows vertically only, never horizontally past its column.',
    ],
    accessibility: [
      'Label is programmatically tied to the control through FormField; required fields expose aria-required, not only an asterisk.',
      'Error text is linked with aria-describedby and announced; the invalid state is never shown by red color alone.',
      'Text and placeholder meet WCAG AA contrast against the field background.',
    ],
    examples: {
      do: [
        'Create portal → "Display name" UiInput with a hint about the 60-character limit.',
        'Package editor → "Description" UiTextarea with autoDir so Persian text aligns right.',
      ],
      dont: [
        'A placeholder "Enter name" with no visible label.',
        'A disabled input used to show the record id the user needs to copy.',
      ],
    },
    evidence: ['wai-aria-apg-patterns', 'fluent-components', 'material-components', 'wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'selection-fields',
    useWhen: [
      '6–15 options from a closed set: UiSelect.',
      'More than 15 options, or options loaded from the server, where typing to filter helps: UiCombobox.',
      'Options that need an icon, description or grouping in the menu: UiSelectMenu.',
      'Several values from a long set, stored as one CSV value: UiSelect with multiple.',
      'Hierarchical options such as folders or org units: UiTreeSelect.',
    ],
    avoidWhen: [
      { when: '2–5 options the user should compare at a glance.', instead: 'choice-fields' },
      { when: 'Two to four peer views or modes of the same content.', instead: 'segmented-control' },
      { when: 'Assigning many records between an available and a selected set.', instead: 'transfer-list' },
      { when: 'Navigating to another page from a dropdown.', instead: 'sidebar-menu' },
      { when: 'A button-style UiAutocomplete used as a typeable filterable picker, or a raw native select in product forms.' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'read-only', 'invalid', 'loading', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Options are ordered by natural order or frequency; alphabetic order only when the list has no natural order.',
      'Server-backed comboboxes show a loading row while fetching and a no-results row naming the query, never an empty popover.',
      'Empty selection in a filter means All and says so in the trigger; a required form select starts empty with a "Select a role" placeholder, not a fake default.',
      'Multi-select shows a count or the first values in the trigger and keeps AND/OR logic inside the open menu, not as sibling badges.',
      'Long option labels truncate with a tooltip in the trigger and wrap in the menu; the menu never runs off-screen.',
      'On phone the menu opens as a full-width sheet or popover with touch-sized rows.',
    ],
    look: [
      'Trigger matches text fields: control radius (rounded-md, 6px), value 14px semibold, label 14px regular above with a 2px gap.',
      'The selected option shows a check mark in the accent; the menu surface is a neutral popover with the floating shadow and rounded-lg.',
      'Option icons are slate or a Tier 2 category hue when the option is a category; never accent-filled rows.',
    ],
    accessibility: [
      'Uses the combobox or listbox pattern with arrow-key navigation, Enter to select and Escape to close, returning focus to the trigger.',
      'The control has an accessible name from FormField; the selected value is announced, not only shown.',
      'Menu rows are at least 24×24 px targets and the selected row is marked with a check, not only a background color.',
    ],
    examples: {
      do: [
        'Users list → roles as a multiple UiSelect inside ToolbarFilterSelect, empty meaning All.',
        'Data Studio → foreign-key table picker as a UiCombobox over 300 tables.',
      ],
      dont: [
        'A 3-option yes/no/maybe dropdown that should be a radio group.',
        'A flattened select of nested folders with indentation faked by spaces.',
      ],
    },
    evidence: ['react-aria-combobox', 'wai-aria-apg-patterns', 'fluent-components', 'material-components', 'wcag-target-size'],
  },
  {
    componentId: 'structured-fields',
    useWhen: [
      'Semantic versions such as 1.4.0 in package and release forms: SemVerInput.',
      'URL segment slugs for portals, pages and packages: UrlSegmentSlugInput.',
      'Any identifier with its own grammar where invalid characters must be blocked as the user types.',
    ],
    avoidWhen: [
      { when: 'Human text such as names, titles or descriptions.', instead: 'text-fields' },
      { when: 'A version or slug picked from existing values rather than typed.', instead: 'selection-fields' },
      { when: 'autoDir left on, or a raw text input used for slugs and semantic versions.' },
    ],
    states: ['focus', 'disabled', 'read-only', 'invalid', 'rtl'],
    ux: [
      'Block or normalize invalid characters as they are typed (lower-case, hyphens) and explain the rule in the hint.',
      'When a slug is derived from a title, show it filled in and editable; stop auto-deriving once the user edits it.',
      'Error messages name the grammar ("Use major.minor.patch, e.g. 1.2.0"), not a generic "Invalid value".',
      'Changing a slug that is already published warns that existing links break.',
    ],
    look: [
      'Value renders in the identifier style (font-mono, 12–14px) with the same field chrome and 6px control radius as text fields.',
      'The field stays left-to-right with auto direction off even inside an RTL form, aligned to the start of its column.',
    ],
    accessibility: [
      'Field has a visible label and a hint linked with aria-describedby that states the allowed format.',
      'Invalid state is announced and shown with a message, not by a red border alone.',
    ],
    examples: {
      do: [
        'Package publish dialog → "Version" SemVerInput suggesting the next patch version.',
        'Create portal → "URL segment" UrlSegmentSlugInput derived from the portal name.',
      ],
      dont: [
        'A slug field with autoDir on that flips to RTL when the portal name is Persian.',
        'A free UiInput for versions that accepts "v1,2".',
      ],
    },
    evidence: ['nngroup-heuristics', 'wai-aria-apg-patterns', 'wcag-22'],
  },
  {
    componentId: 'ai-fields',
    useWhen: [
      'A form field where the assistant can suggest a value from neighbor fields (description, keywords, translations): AiAssistFormField.',
      'Semantic validation of free text against a rubric, static or bound to a list of values, beyond what a regex can check.',
      'Section-level structured extraction that fills several fields of a FormSection from pasted text.',
    ],
    avoidWhen: [
      { when: 'An open-ended conversation with the assistant about the page.', instead: 'ai-chat-panel' },
      { when: 'Fields whose value has one correct answer the system already knows — fill it, do not suggest it.', instead: 'text-fields' },
      { when: 'Structured extract launched from FormSection headerExtra, or a sparkle icon that does not reserve the pair-grid label slot.' },
    ],
    states: ['focus', 'disabled', 'read-only', 'invalid', 'loading', 'error', 'rtl'],
    ux: [
      'A suggestion is never written silently: it is shown as a proposal the user applies or dismisses.',
      'While the model works, show a loading state on the AI action only; the field stays editable and the form stays usable.',
      'When the model fails or no model is configured, say so in one line and hide or disable the AI action, never block Save.',
      'Semantic validation feedback explains which rubric item failed and is advisory unless the form spec makes it blocking.',
      'The AI action label names the outcome ("Suggest description"), not "AI" or a bare sparkle.',
    ],
    look: [
      'The AI action is an icon-sized secondary control in the reserved label slot, never a filled accent button competing with Save.',
      'Proposed text is shown in a neutral well with 12px meta naming it a suggestion; no gradient or glow decoration on the field.',
    ],
    accessibility: [
      'The AI action has an accessible name and keyboard access; suggestions and validation results are announced via a polite live region.',
      'Suggestion state is marked with text ("Suggested"), not by color or an icon alone.',
    ],
    examples: {
      do: [
        'Package editor → "Description" AiAssistFormField proposing a description from name and tables, applied on Accept.',
        'Create customer form → paste an email signature and extract name, phone and company into the section.',
      ],
      dont: [
        'Overwriting the title field with a generated value as soon as the dialog opens.',
        'A large violet "Generate with AI" button in the dialog footer next to Create.',
      ],
    },
    evidence: ['nngroup-heuristics', 'wcag-22', 'fluent-components'],
  },
  {
    componentId: 'ai-chat-panel',
    useWhen: [
      'Any chat with the assistant that is scoped to a host surface — SQL Console, Image Editor, Server Functions editor or the AppEndO header agent: UiContextChatPanel.',
      'The host must send page context and actions and choose agency (ask, read-only or agentic) for the conversation.',
      'Answers include code that should render as ChatCodeBlock with changed-line diffs against a baseline.',
    ],
    avoidWhen: [
      { when: 'A single suggestion or validation tied to one form field.', instead: 'ai-fields' },
      { when: 'Rebuilding chat chrome per surface, per-host Ask / Safe / Auto toggles, or keeping session history inside the panel instead of the host window.' },
      { when: 'Showing a log or timeline of past events that is not a conversation.', instead: 'record-subject-timeline' },
    ],
    states: ['focus', 'disabled', 'loading', 'empty', 'error', 'overflow', 'phone', 'rtl'],
    ux: [
      'The empty state says what the assistant can do on this surface and offers 2–4 starter commands, not a blank list.',
      'While sending, show the sending indicator and keep the prompt text until the request is accepted; failures keep the text and offer retry.',
      'When no model is available, the composer is disabled with one line explaining how to configure a model.',
      'Enter sends and Shift+Enter adds a new line; the prompt grows up to a limit and then scrolls.',
      'Agentic actions that change data are listed as command cards the user confirms; the current agency is always visible near the composer.',
      'Code longer than five lines is collapsed with a show-more control.',
    ],
    look: [
      'The panel is a neutral surface; user and assistant messages differ by alignment and a muted well, not by saturated bubble fills.',
      'Message text is 14px, meta and timestamps 12px, code font-mono; the Send button is the only accent-filled action in the composer.',
      'Docking, width and placement come from the host; the panel never sets its own fixed position.',
    ],
    accessibility: [
      'The message list is a log region that announces new assistant messages politely without stealing focus from the prompt.',
      'The prompt has an accessible name, and Send, model picker and agency picker are keyboard reachable with visible focus.',
      'Agency mode is stated in text, not only by button color.',
    ],
    examples: {
      do: [
        'SQL Console → UiContextChatPanel docked at the end edge, sending the current query as context in read-only agency.',
        'Header agent → agentic mode proposing a CRUD change as a command card the user confirms.',
      ],
      dont: [
        'A custom chat list with its own textarea inside the Image Editor.',
        'An agent that edits records with no visible agency mode and no confirmation.',
      ],
    },
    evidence: ['nngroup-heuristics', 'wcag-22', 'fluent-components', 'material-components'],
  },
  {
    componentId: 'date-time',
    useWhen: [
      'Calendar-aware dates, ranges or times where the stored value is ISO and the display follows the user culture (Gregorian, Persian or Islamic calendar).',
      'A date the user types or picks from a popover calendar: date field or date picker pattern.',
      'A start and end pair that must stay ordered: date range pattern with common range presets.',
      'Times or date-times that need an explicit time zone.',
    ],
    avoidWhen: [
      { when: 'Dates typed as free text or stored as locale-formatted strings.', instead: 'text-fields' },
      { when: 'A month-at-a-glance view of scheduled items rather than a value input.', instead: 'calendar-grid' },
      { when: 'Tasks on a time axis with durations and dependencies.', instead: 'gantt' },
      { when: 'A selection mode that does not match the pattern, such as multiple dates in a time field.' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'read-only', 'invalid', 'phone', 'rtl'],
    ux: [
      'Display follows the active culture calendar and locale, but the stored and sent value is always ISO.',
      'The field accepts typing as well as picking; the popover calendar is a helper, never the only input path.',
      'Constraints (future only, business days) disable invalid days in the calendar and explain the rule in the hint.',
      'A range end before its start is rejected with a message, not silently swapped.',
      'Presets such as Today, Last 7 days and This month appear only when the task is filtering, not for birth dates.',
      'On phone the calendar opens full width with touch-sized day cells.',
    ],
    look: [
      'The field uses the same chrome, 14px semibold value and 6px control radius as text fields; the calendar is a floating popover with rounded-lg.',
      'Selected day and range ends use the accent; the in-range band is a light accent wash; today is marked with a ring, not a fill.',
      'Weekends and disabled days use slate tones, never status red.',
    ],
    accessibility: [
      'Date segments and calendar grid follow the date picker pattern with arrow-key navigation and announced month changes.',
      'Each segment and the calendar button have accessible names; the calendar mirrors correctly in RTL.',
      'Selected and today states are not shown by color alone.',
    ],
    examples: {
      do: [
        'Logs toolbar → date range with Today and Last 7 days presets, shown in the Persian calendar for fa users.',
        'Create event → date-time field with an explicit Asia/Tehran time zone.',
      ],
      dont: [
        'A text input with a "yyyy/mm/dd" placeholder.',
        'Storing "1403/05/12" as the record value.',
      ],
    },
    evidence: ['react-aria-datepicker', 'wai-aria-apg-patterns', 'fluent-components', 'material-components'],
  },
  {
    componentId: 'file-media-input',
    useWhen: [
      'Selecting, validating and uploading files with a size and type limit: FileMediaInput with the button or drop-zone preset.',
      'Uploading images that need a preview, crop or optimize step: image or avatar preset.',
      'Uploading several files with per-file progress, retry, cancel and remove: queue preset.',
    ],
    avoidWhen: [
      { when: 'Browsing and choosing media that already exists on the server without uploading — an upload control is the wrong affordance there.' },
      { when: 'Viewing a document after upload rather than choosing it.', instead: 'document-viewer' },
      { when: 'Capturing a handwritten signature.', instead: 'signature-pad' },
      { when: 'Drop-only selection with no button, or no size and count limit.' },
    ],
    states: ['hover', 'focus', 'disabled', 'invalid', 'loading', 'error', 'empty', 'phone', 'rtl'],
    ux: [
      'Always offer a browse button; drag and drop is an extra path, never the only one.',
      'State accepted types and the maximum size before selection, and reject a wrong file with a message naming the rule.',
      'Each queued file shows progress and its own retry, cancel and remove actions; one failure does not cancel the others.',
      'Show a preview for images before the form is saved, and keep the previous file until the new upload succeeds.',
      'On phone the drop zone collapses to the browse button with the camera option where the browser offers it.',
    ],
    look: [
      'The drop zone is a neutral dashed border with rounded-lg; while dragging it shows an accent border, never a saturated fill.',
      'File names are 14px, size and type meta 12px slate-500; success and error use status emerald and red on the icon and message only.',
      'Progress bars use the accent per the 10% rule.',
    ],
    accessibility: [
      'The browse control is a real button with an accessible name, and the instructions about type and size are linked to it.',
      'Upload progress and errors are announced in a live region; remove and retry buttons are at least 24×24 px.',
    ],
    examples: {
      do: [
        'Profile → avatar preset with crop, keeping the old avatar until the upload succeeds.',
        'Package import → drop zone accepting one .zip up to the stated size, with a browse button.',
      ],
      dont: [
        'A drop area with the text "Drop files here" and no way to browse.',
        'An upload that fails silently and clears the chosen file.',
      ],
    },
    evidence: ['react-aria-dropzone', 'wcag-target-size', 'wcag-22', 'nngroup-heuristics'],
  },
  {
    componentId: 'transfer-list',
    useWhen: [
      'Assigning many records between an available and a selected set, such as users to a role or columns to a view: SideBySideTransferList.',
      'Ordered or bulk assignment where seeing both sides at once matters more than compactness.',
    ],
    avoidWhen: [
      { when: 'Picking one value from a list.', instead: 'selection-fields' },
      { when: 'A few independent on/off choices that fit on screen.', instead: 'choice-fields' },
      { when: 'Tagging a record with free labels.', instead: 'chip' },
      { when: 'Reordering one list without moving items between lists.', instead: 'sortable-list' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Both lists have column headers naming the set ("Available users", "Members") with counts.',
      'Items move by move buttons, double-click and keyboard; drag is an extra path, never the only one.',
      'Each list has its own empty copy that says what to do ("Move users here to add them").',
      'Lists over about 50 items get a filter field above each side and scroll inside a bounded height.',
      'On phone the two lists stack vertically with the move actions between them.',
      'In RTL the available list is on the right and move arrows mirror.',
    ],
    look: [
      'Both lists are neutral panels with rounded-lg and a slate border; the tone prop stays slate unless the lists are a named category.',
      'Selected rows use a light accent wash and accent check, rows are 14px, counts 12px.',
      'Move buttons are icon-only secondary buttons, not filled accent buttons.',
    ],
    accessibility: [
      'Each list is a listbox with an accessible name; move buttons have names like "Add selected" and "Remove selected".',
      'Every pointer action (drag, double-click) has a keyboard equivalent and moved items are announced.',
    ],
    examples: {
      do: [
        'Roles → members editor moving users from Available to Members with counts on both headers.',
        'Grid view settings → choosing and ordering visible columns.',
      ],
      dont: [
        'A 400-user multi-select dropdown for role membership.',
        'A transfer list whose right side is blank with no empty copy.',
      ],
    },
    evidence: ['wai-aria-apg-patterns', 'fluent-components', 'nngroup-heuristics'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
