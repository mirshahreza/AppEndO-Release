import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/**
 * Usage cards — Feedback & status and Identity & decoration families.
 * Status colors are fixed (emerald / amber / red / cyan), never the accent (ui-design-system.md §1 Tier 3).
 */
export const FEEDBACK_IDENTITY_USAGE_CARDS = [
  {
    componentId: 'toast',
    useWhen: [
      'Short, non-blocking feedback after an action the user just took (saved, copied, sent): showAppFeedbackToast through AppToastHost.',
      'A server or save error that the user must notice but that does not belong to one field: error toast that stays until dismissed.',
      'Feedback with at most one follow-up action such as Undo or View.',
    ],
    avoidWhen: [
      { when: 'A destructive or irreversible decision that needs an explicit answer.', instead: 'confirm' },
      { when: 'Field-level validation – show the error under the field.', instead: 'text-fields' },
      { when: 'A failed page or panel load that needs Retry in place.', instead: 'loading-error-empty' },
      { when: 'Long-running work whose progress the user watches.', instead: 'progress' },
    ],
    states: ['hover', 'focus', 'error', 'phone', 'rtl'],
    ux: [
      'Success and info toasts auto-dismiss after about 2.6–4 seconds; error toasts stay until the user closes them.',
      'One message per toast, in sentence case, naming the object ("Customer saved"), with at most one action.',
      'Toasts appear top center and stack newest on top; do not fire a toast for every row in a bulk action – summarize once.',
      'Hovering or focusing a toast pauses its timer.',
      'Never use ad-hoc HeroUI toasts; all feedback goes through AppToastHost.',
    ],
    look: [
      'Type colors are the fixed status set – success emerald, warning amber, error red, info cyan – shown on the icon and edge, never the accent.',
      'The toast body is a neutral white surface with rounded-lg and SHADOW_FLOATING; message 14px regular, optional title 14px semibold.',
      'Close is a 14px slate icon button at the end edge.',
    ],
    accessibility: [
      'Toasts render in a live region: role="status" for success and info, role="alert" for errors.',
      'The type is conveyed by icon and text, not by color alone, and the close button has an accessible name.',
      'Toasts never steal focus; their single action is reachable by keyboard.',
    ],
    examples: {
      do: [
        'Settings switch saves immediately and shows "Weekly digest turned on" as a success toast.',
        'Save fails with a persistent error toast that says what failed and how to retry.',
      ],
      dont: [
        'A toast with Retry, Details and Report buttons.',
        'An error toast that disappears after three seconds.',
      ],
    },
    evidence: ['carbon-components', 'material-components', 'fluent-components', 'wcag-22'],
  },
  {
    componentId: 'skeleton',
    useWhen: [
      'Content whose layout is known while it loads (cards, forms, list rows, avatars): UiSkeleton preset that matches the final layout.',
      'Panels inside a loaded page that fetch their own data after the shell is visible.',
    ],
    avoidWhen: [
      { when: 'Work of unknown or measurable duration where the user waits for a result.', instead: 'progress' },
      { when: 'Full route or grid initial load, which uses the portal logo and orbit ring.', instead: 'loading-error-empty' },
      { when: 'Loads that finish in under about 300 ms – render nothing rather than flash a skeleton.' },
    ],
    states: ['loading', 'phone', 'rtl'],
    ux: [
      'The skeleton has the same size and position as the final content so nothing jumps when data arrives.',
      'Delay the skeleton briefly so fast loads do not flash; replace it in one step when data is ready.',
      'If loading fails, swap the skeleton for an error with Retry; never leave a skeleton spinning forever.',
      'Skeleton lines follow the reading direction and start at the start edge in RTL.',
    ],
    look: [
      'Placeholder blocks use a neutral slate-100 to slate-200 fill with the radius role of the content they stand for (rounded-sm text, rounded-lg card, rounded-full avatar).',
      'Shimmer is subtle and neutral, never accent-colored.',
    ],
    accessibility: [
      'The busy host sets aria-busy="true" and a screen-reader-only loading label; placeholder blocks are aria-hidden.',
      'Shimmer animation stops under prefers-reduced-motion and shows static blocks.',
    ],
    examples: {
      do: [
        'Dashboard tiles show card-shaped skeletons until their stats arrive.',
      ],
      dont: [
        'A three-line text skeleton that is replaced by a tall chart.',
      ],
    },
    evidence: ['carbon-components', 'material-components', 'wcag-animation-interactions'],
  },
  {
    componentId: 'progress',
    useWhen: [
      'An operation with a known amount of work (upload, import, export, migration step): determinate UiProgress with a value.',
      'An operation in progress whose duration is unknown but that the user waits for: indeterminate UiProgress with a label.',
      'Showing the terminal status of a long job (completed, failed, canceled).',
    ],
    avoidWhen: [
      { when: 'Page or panel content loading whose layout is known.', instead: 'skeleton' },
      { when: 'Step-by-step position in a multi-step task.', instead: 'stepper' },
      { when: 'A static KPI ratio such as storage used.', instead: 'stat-trend' },
    ],
    states: ['loading', 'error', 'phone', 'rtl'],
    ux: [
      'Determinate mode always has a value and a readable output ("42 of 120 rows" or "35%"); never fake a percentage.',
      'Pair the bar with a label that names the operation, and offer Cancel when the job can be stopped.',
      'End in a terminal state: success message, or an error with the reason and a Retry action.',
      'The bar fills from the start edge, so in RTL it grows right to left.',
    ],
    look: [
      'The running fill uses the accent (Tier 1 progress bars); terminal states switch to the fixed status colors – emerald done, red failed, amber partial.',
      'Track is neutral slate-100; caps use rounded-xs; label 14px, output 12px tabular digits.',
    ],
    accessibility: [
      'Use role="progressbar" with aria-valuenow, aria-valuemin and aria-valuemax for determinate mode, and an accessible name.',
      'Completion and failure are announced through a live region, and status is not shown by color alone.',
      'A blocking progress overlay traps focus inside it and restores focus when it closes.',
    ],
    examples: {
      do: [
        'Package install shows "Installing 3 of 7 modules" with a determinate bar and Cancel.',
      ],
      dont: [
        'A progress bar that jumps from 0 to 100% to look busy.',
        'A red accent bar used for a successful export.',
      ],
    },
    evidence: ['carbon-components', 'material-components', 'wai-aria-apg-patterns', 'wcag-22'],
  },
  {
    componentId: 'loading-error-empty',
    useWhen: [
      'A route, panel or grid that is loading: LoadingSpinner shown after a short delay, or the portal logo with orbit ring for route loads.',
      'A failed load that the user can retry: QueryErrorPanel with the reason and Retry.',
      'Nothing to show yet: SectionEmptyState that says what is missing and offers the next action.',
    ],
    avoidWhen: [
      { when: 'Field-level validation feedback.', instead: 'text-fields' },
      { when: 'Transient confirmation after an action.', instead: 'toast' },
      { when: 'Content with a known layout that can reserve its space while loading.', instead: 'skeleton' },
    ],
    states: ['loading', 'empty', 'error', 'phone', 'rtl'],
    ux: [
      'Delay spinners by a few hundred milliseconds so fast loads do not flash.',
      'Empty copy is specific to the context ("No customers yet", "No results for this filter") and offers the next action (Create customer, Clear filters).',
      'Distinguish "nothing exists" from "nothing matches the filter" – the second offers Clear filters, not Create.',
      'Error panels say what failed in plain words, offer Retry, and hide technical details behind a Details toggle.',
      'Never leave a blank area or a lone dash where content should be.',
    ],
    look: [
      'Empty and error states sit on the neutral surface; the 20px icon is slate for empty and red for error, never accent-filled.',
      'Title 16px semibold, description 14px slate-600; the next action is the one filled button in that state.',
      'The loading ring may use the accent (route loading); no visible "Loading…" text in grids.',
    ],
    accessibility: [
      'The status region uses role="status" for loading and empty and role="alert" for errors.',
      'Retry and next-action buttons are real buttons with clear names and receive focus only when the user moves there.',
    ],
    examples: {
      do: [
        'Empty Customers list shows "No customers yet" with a Create customer button.',
        'Failed report load shows QueryErrorPanel with Retry and a collapsed Details section.',
      ],
      dont: [
        'A generic "No data" text in the middle of an empty grid.',
        'A spinner that flashes for 50 ms on every refresh.',
      ],
    },
    evidence: ['nngroup-heuristics', 'carbon-components', 'material-components'],
  },
  {
    componentId: 'avatar',
    useWhen: [
      'Representing a person or entity (user, company, agent) with a photo, initials or icon fallback: UiAvatar.',
      'A person beside their name and role in lists and cards: AvatarWithCaption.',
      'A small group of participants with an overflow count (+3).',
    ],
    avoidWhen: [
      { when: 'Decorative imagery that does not identify anyone.', instead: 'html-image' },
      { when: 'A full profile summary with contact details and actions.', instead: 'user-card' },
      { when: 'A name and caption pair inside a table cell.', instead: 'avatar-with-caption' },
    ],
    states: ['loading', 'error', 'rtl'],
    ux: [
      'Fallback order is photo, then initials from the source name, then a generic person or entity icon.',
      'Initials always come from a real name; never show initials without the name available nearby or as the accessible name.',
      'Group avatars show at most 3–5 faces and a +N overflow that lists the rest on hover or focus.',
      'A broken image URL falls back silently to initials, never to a broken-image icon.',
    ],
    look: [
      'Avatars are rounded-full (people) or rounded-sm (companies and entities) in fixed sizes that match the icon ramp.',
      'Initials fallback uses a neutral or Tier 2 hue derived from the name, never the accent.',
      'Presence uses a small status dot in the fixed status colors (emerald online, amber away) with a white ring.',
    ],
    accessibility: [
      'The avatar has an accessible name (the person or entity name); purely repeated avatars next to the visible name are aria-hidden.',
      'Presence is not shown by color alone – include it in the accessible name or a tooltip.',
    ],
    examples: {
      do: [
        'Users grid shows AvatarWithCaption with photo, name and role.',
      ],
      dont: [
        'Showing "MM" initials with no name anywhere on the screen.',
        'A green dot as the only sign that someone is online.',
      ],
    },
    evidence: ['material-components', 'fluent-components', 'apple-hig-components', 'wcag-22'],
  },
  {
    componentId: 'endo-companion',
    useWhen: [
      'Giving the AppEndO Agent its one recognizable face (EndoCompanionFace) where the assistant speaks or waits, such as the chat panel greeting or an empty assistant state.',
      'Exploring face presets, travel hops and drawing looks for the companion in the Base Components playground.',
    ],
    avoidWhen: [
      { when: 'Production chat chrome that needs a plain assistant icon, or a second header Bot next to the existing one.', instead: 'icon-sets' },
      { when: 'Representing a human user or company.', instead: 'avatar' },
      { when: 'Ambient decoration on a page background.', instead: 'orbit-bg' },
    ],
    states: ['default', 'loading', 'phone', 'rtl'],
    ux: [
      'Show at most one companion face per screen, tied to the assistant, never as random decoration.',
      'Expressions follow the assistant state (idle, thinking, answering, error) and change only on real state changes.',
      'Idle and travel animations are short and stop after a few loops; they never block input.',
      'Gaze and travel mirror in RTL so the companion faces into the content.',
    ],
    look: [
      'Keep the rig rules: a face always has brows, and the rim and trims stay deliberately asymmetric.',
      'The companion sits on the neutral surface at a fixed small size; it is not scaled into a hero illustration in Studio.',
      'Color comes from the companion look tokens, not from status colors, so it is never read as success or error.',
    ],
    accessibility: [
      'The face is decorative (aria-hidden) unless it is the only sign of assistant state, in which case the state is also given in text.',
      'All motion stops under prefers-reduced-motion and the face shows a static expression.',
    ],
    examples: {
      do: [
        'AppEndO Agent panel shows the companion in a thinking pose while the reply streams.',
      ],
      dont: [
        'Companion faces scattered on dashboard tiles as decoration.',
      ],
    },
    evidence: ['wcag-animation-interactions', 'apple-hig-components', 'nngroup-heuristics'],
  },
  {
    componentId: 'phone-number',
    useWhen: [
      'Showing a callable phone number with dial and WhatsApp actions in one pill badge: PhoneContactActionsBadge.',
      'Showing phone digits read-only in a consistent LTR tabular format: PhoneNumberDisplay.',
    ],
    avoidWhen: [
      { when: 'Raw tel: links or digits beside loose action icons – use the shared badge.' },
      { when: 'Entering or editing a phone number in a form.', instead: 'text-fields' },
      { when: 'A full contact summary with avatar and several channels.', instead: 'user-card' },
    ],
    states: ['hover', 'focus', 'disabled', 'invalid', 'phone', 'rtl'],
    ux: [
      'Digits always render LTR with tabular figures, even inside RTL pages, and keep the international prefix.',
      'Invalid or incomplete numbers show the digits without dial or WhatsApp actions.',
      'On phone the dial circle opens the dialer directly; on desktop it may copy or open the system handler.',
    ],
    look: [
      'Digits and action circles live inside one rounded-full pill with a neutral surface; digits 14px semibold tabular.',
      'Action circles use small icons; WhatsApp may use its emerald brand hue at icon size only, never a filled pill.',
    ],
    accessibility: [
      'Each action circle is a labeled button or link ("Call +98…", "WhatsApp +98…") with a target of at least 24×24 px.',
      'The number is readable text that screen readers announce digit by digit, not an image.',
    ],
    examples: {
      do: [
        'Customer row shows the mobile number in PhoneContactActionsBadge with dial and WhatsApp circles.',
      ],
      dont: [
        'A phone number in an RTL page whose digits flip order.',
        'Call and WhatsApp icons floating after the number with no shared badge.',
      ],
    },
    evidence: ['wcag-target-size', 'material-components', 'apple-hig-components'],
  },
  {
    componentId: 'chip',
    useWhen: [
      'A compact status, category, count or tag on a row or card: UiChip.',
      'Removable values in an input or an applied filter the user can clear.',
      'Toggleable filter chips when the options are few and short.',
    ],
    avoidWhen: [
      { when: 'A primary or secondary action – chips are not buttons for commands.', instead: 'buttons' },
      { when: 'Long prose or sentences.', instead: 'plain-text' },
      { when: 'A number on an icon (unread count).', instead: 'notification-badge' },
      { when: 'A status with its date nested inside it in a grid cell.', instead: 'status-chip-with-nested-date' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'overflow', 'rtl'],
    ux: [
      'Chip labels are one to three words in sentence case; long labels truncate with a tooltip.',
      'Many chips wrap, or collapse into an overflow summary (+4) instead of a second scroll bar.',
      'A removable chip has one remove button with the X icon; Backspace removes the last chip in an input.',
      'Icons and remove buttons sit at logical start and end so chips mirror in RTL.',
    ],
    look: [
      'Chips are 12px text on rounded-sm (or rounded-full for pills) with a light tinted background, border and darker text of one hue.',
      'Status chips use the fixed status colors (emerald, amber, red, cyan); category chips use Tier 2 hues; neither uses the accent.',
      'Colors come from named palette hues only, never arbitrary per-chip hex values.',
      'Selected filter chips use the accent outline or check mark, since "on" states are Tier 1.',
    ],
    accessibility: [
      'Interactive chips have button semantics (or option or checkbox in a group), and static chips are plain text.',
      'Meaning is carried by the label and icon, not by color alone.',
      'Remove buttons have an accessible name like "Remove Tehran" and a target of at least 24×24 px.',
    ],
    examples: {
      do: [
        'Orders grid shows an emerald "Paid" chip and an amber "Pending" chip.',
        'Filter bar shows applied filters as removable chips.',
      ],
      dont: [
        'A chip labeled "Delete" that performs a delete.',
        'Each tag in a random hex color chosen per record.',
      ],
    },
    evidence: ['material-components', 'carbon-components', 'fluent-components', 'wcag-target-size'],
  },
  {
    componentId: 'orbit-border',
    useWhen: [
      'The approved small targets that already use the comet: the portal logo during route loading and dialog or wizard shell accents (OrbitBorderFrame).',
      'A single short-lived highlight that draws the eye to one small element while it is busy.',
    ],
    avoidWhen: [
      { when: 'Large surfaces such as cards, panels or whole pages.', instead: 'surface-box' },
      { when: 'Communicating essential status (error, success, in progress) – use explicit progress or status.', instead: 'progress' },
      { when: 'Decorating every card on a dashboard to make it feel alive.' },
    ],
    states: ['default', 'loading'],
    ux: [
      'Motion always has a static fallback: under reduced motion the border shows a still accent segment or plain border.',
      'One orbit at a time on a screen; never several comets competing.',
      'Never render an empty orbit – skip it until the wrapped content (for example the logo) is available.',
    ],
    look: [
      'The comet uses the accent preset by default and follows the target true perimeter and radius role.',
      'Stroke stays thin with a short tail and soft glow; it never changes the size or layout of the wrapped element.',
    ],
    accessibility: [
      'The orbit is decorative and aria-hidden; any meaning it suggests (busy) is also exposed as text or aria-busy.',
      'Animation stops under prefers-reduced-motion and never flashes more than three times per second.',
    ],
    examples: {
      do: [
        'Route loading wraps the portal logo in the accent orbit ring.',
      ],
      dont: [
        'An orbit comet running around every grid row.',
      ],
    },
    evidence: ['wcag-animation-interactions', 'wcag-22'],
  },
  {
    componentId: 'orbit-bg',
    useWhen: [
      'A portal theme that turns on atmosphere decoration behind a small, approved hero or splash surface (OrbitBgFrame).',
      'Landing or login surfaces in a portal where ambient motion is part of the portal skin.',
    ],
    avoidWhen: [
      { when: 'Dense data surfaces such as grids, forms or dashboards.', instead: 'surface-box' },
      { when: 'Communicating essential status – decoration never carries meaning.', instead: 'loading-error-empty' },
      { when: 'Studio chrome, where decoration is off by default.' },
    ],
    states: ['default', 'phone'],
    ux: [
      'Decoration is off by default in Studio and turned on only by a portal theme.',
      'Motion has a static fallback: reduced motion or Save-Data shows the still wash without moving bodies.',
      'Content on top stays fully readable at every frame; the background never sits behind body text blocks.',
    ],
    look: [
      'Motion bodies and wash are soft and low-contrast, derived from the portal accent at a whisper level, never a saturated slab.',
      'The host keeps its neutral surface; the orbit fill sits behind content and never tints cards or inputs.',
    ],
    accessibility: [
      'The background is aria-hidden and text over it meets WCAG AA contrast on the busiest frame.',
      'All motion stops under prefers-reduced-motion.',
    ],
    examples: {
      do: [
        'A portal login hero with a slow orbit background turned on by the portal theme.',
      ],
      dont: [
        'An animated orbit fill behind the Users grid.',
      ],
    },
    evidence: ['wcag-animation-interactions', 'mdn-save-data', 'wcag-22'],
  },
  {
    componentId: 'icon-sets',
    useWhen: [
      'Choosing a navigation icon from a registered pack (lucide by default; tabler, phosphor, heroicons where a portal theme allows) for menus and nav items.',
      'Auditing icon sizes, RTL mirroring and naming across registered packs before using them in a portal.',
    ],
    avoidWhen: [
      { when: 'Replacing text labels for unfamiliar actions – pair the icon with a label or tooltip.', instead: 'buttons' },
      { when: 'Product UI chrome in Studio, which uses Lucide only – do not mix a second icon set into Studio controls.' },
      { when: 'Pack IDs that are not registered in the icon pack manifest.' },
    ],
    states: ['default', 'rtl'],
    ux: [
      'Icons support a label; an icon alone is used only for universally known actions and always has a tooltip.',
      'Directional icons (arrows, chevrons, back, send) mirror in RTL; non-directional ones (search, clock) do not.',
      'Store icons as a pack plus name reference; never paste raw SVG markup into nav data.',
    ],
    look: [
      'Sizes are only 12, 14, 16 and 20 px (chip, button and nav, section, page and empty) with the default stroke.',
      'Icons are slate for structure, Tier 2 when the icon is a category, accent only for the active nav item.',
      'Icon and label sit in one inline-flex row with gap-1.5 compact or gap-2 for headers, never flush against text.',
    ],
    accessibility: [
      'Decorative icons next to a label are aria-hidden; icon-only controls get an accessible name.',
      'Icons that carry status pair with text, since an icon shape or color alone is not enough.',
    ],
    examples: {
      do: [
        'Portal menu editor picks a tabler icon for a nav item; the label still shows beside it.',
      ],
      dont: [
        'A back arrow that points the wrong way in the Persian portal.',
        'A Studio toolbar mixing Lucide and Phosphor glyphs.',
      ],
    },
    evidence: ['material-components', 'apple-hig-components', 'fluent-components', 'wcag-22'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
