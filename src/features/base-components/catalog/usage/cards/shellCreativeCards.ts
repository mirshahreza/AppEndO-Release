import type { BaseComponentUsageCard } from '../baseComponentUsageTypes';

/**
 * Usage cards — Shell and Creative families. Decoration and motion default off in Studio and are
 * allowed per portal theme (ui-design-system.md §0–§1, owner decision 3); every moving piece has a
 * reduced-motion and Save-Data fallback (wcag-animation-interactions, mdn-save-data).
 */
export const SHELL_CREATIVE_USAGE_CARDS = [
  {
    componentId: 'shell-foundation',
    useWhen: [
      'Composing a portal shell from registered regions (ShellFrame, ShellRegion, ShellSurface, ShellResponsiveDrawer) in the Shell Designer.',
      'Choosing fluid or bounded page width and the header, sidebar, aside and footer regions a portal shows.',
      'Auditing a shell region across viewports, RTL and forced colors before a portal publishes it.',
    ],
    avoidWhen: [
      { when: 'Page-local layout inside the content host – use layout components, not shell regions.', instead: 'component-layout' },
      { when: 'Changing the Studio admin shell sidebar, header or logo geometry, which is locked unless the operator confirms a shell fix.' },
      { when: 'A side panel inside one editor page.', instead: 'dock-pane' },
    ],
    states: ['loading', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Use only registered component IDs; never fabricate props for recipe-only leaves.',
      'The content host owns scrolling for pages; the shell route outlet stays overflow-hidden so the frame never jumps.',
      'On phone the sidebar becomes ShellResponsiveDrawer with a visible menu button and an Escape close.',
      'Regions use logical sides (start, end) so the whole frame mirrors in RTL.',
    ],
    look: [
      'Shell surfaces (header, sidebar, page body) are neutral slate fills; accent appears only on the active item indicator and the brand mark.',
      'Surface treatment (neutral, raised, inset, glass) and radius scale are portal skin; Studio stays on the platform default theme.',
      'Page title in the header uses the 20px bold role; region spacing comes from the 4px scale, never ad-hoc pixel gaps.',
    ],
    accessibility: [
      'Regions map to landmarks (banner, navigation, main, complementary, contentinfo) with one main per page.',
      'A skip link moves focus to main, and focus order follows header, navigation, then content.',
      'The shell keeps AA contrast and visible focus in forced-colors mode.',
    ],
    examples: {
      do: [
        'A package portal uses a bounded ShellFrame with header, sidebar and footer regions and a drawer on phone.',
      ],
      dont: [
        'A page that draws its own fake header bar inside the content host.',
        'Widening the Studio sidebar by a few pixels as a drive-by tweak.',
      ],
    },
    evidence: ['fluent-components', 'material-navigation-rail', 'wai-aria-apg-patterns', 'wcag-22'],
  },
  {
    componentId: 'shell-navigation',
    useWhen: [
      'Rendering a portal menu manifest as sidebar or top navigation: ShellNavRoot, ShellSidebarNavigation, ShellTopNavigation.',
      'Navigation with groups, badges, featured items or descriptions driven by the published manifest.',
    ],
    avoidWhen: [
      { when: 'Ad-hoc route arrays hardcoded in a page.' },
      { when: 'Switching between peer views inside one page.', instead: 'tabs' },
      { when: 'The Studio admin sidebar menu.', instead: 'sidebar-menu' },
      { when: 'Showing the path to the current page.', instead: 'breadcrumbs' },
    ],
    states: ['hover', 'focus', 'selected', 'disabled', 'loading', 'empty', 'overflow', 'phone', 'rtl'],
    ux: [
      'Pick the interaction model honestly (list, disclosure, menubar, tree) and keep its keyboard model; never relabel a disclosure renderer as tree or menubar.',
      'The active path is always visible: the current item is marked and its parent groups are open.',
      'Every open state has an escape path – Escape closes menus and drawers and returns focus to the trigger.',
      'Product navigation uses portal-relative targets and never links into Studio.',
      'Long labels truncate with a tooltip; on phone navigation moves into the drawer.',
    ],
    look: [
      'Active item uses the accent indicator and accent text or icon; the nav background stays neutral.',
      'Item labels 14px regular, group headers 12px eyebrow, badges 12px; icons 14px with gap-3 in nav rails.',
      'Category icons may use a Tier 2 hue at icon size; never color whole items or groups.',
    ],
    accessibility: [
      'Navigation sits in a nav landmark with an accessible name, and the current item has aria-current="page".',
      'Expandable groups expose aria-expanded on a button trigger; badges include their meaning in the accessible name.',
      'Item targets are at least 24×24 px, and focus is visible on every item.',
    ],
    examples: {
      do: [
        'Portal sidebar renders the published menu manifest with grouped items and an aria-current active item.',
      ],
      dont: [
        'A package page that links its menu to /studio/… editors.',
        'A disclosure list announced as a menubar with no arrow-key support.',
      ],
    },
    evidence: ['wai-aria-apg-patterns', 'material-navigation-rail', 'fluent-components', 'wcag-target-size'],
  },
  {
    componentId: 'shell-effects',
    useWhen: [
      'A portal theme that turns on a registered ambient effect (aurora, mesh gradient, film grain…) on a shell target: ShellEffectLayer or ShellEffectStack.',
      'Composing up to a few bounded effect layers with the subtle preset behind a portal hero or header.',
    ],
    avoidWhen: [
      { when: 'Essential content or status communication – effects carry no meaning.', instead: 'loading-error-empty' },
      { when: 'Studio chrome, where decoration is off by default.' },
      { when: 'A small motion accent on one element.', instead: 'orbit-border' },
    ],
    states: ['default', 'phone'],
    ux: [
      'Effects default off in Studio and are turned on only by a portal theme; the subtle preset is the default.',
      'Every effect declares a fallback (static, simplified or hidden) used under reduced motion, reduced transparency and Save-Data.',
      'Use only registered effect IDs with parameters inside that effect schema.',
      'Pointer and scroll interactions are optional flourishes; nothing depends on them.',
    ],
    look: [
      'Effects sit in the background plane behind content and stay low-contrast; they never tint cards, inputs or grids.',
      'Hues come from the portal accent at whisper strength; status colors are never used as decoration.',
    ],
    accessibility: [
      'Effect layers are aria-hidden and text over them meets AA contrast on the worst frame.',
      'Motion stops under prefers-reduced-motion, and nothing flashes more than three times per second.',
    ],
    examples: {
      do: [
        'A marketing portal header with a subtle aurora layer and a static fallback for reduced motion.',
      ],
      dont: [
        'Four stacked animated effects behind the content host of a data-entry portal.',
      ],
    },
    evidence: ['wcag-animation-interactions', 'mdn-save-data', 'webgl-best-practices', 'wcag-22'],
  },
  {
    componentId: 'landing-widgets',
    useWhen: [
      'Building a public portal or site page from registered sections (hero, feature grid, pricing, FAQ, contact) with LandingWidgetRenderer and typed content.',
      'Marketing or onboarding pages of a package portal that need ready landing sections rather than admin lists.',
    ],
    avoidWhen: [
      { when: 'Admin or data-entry screens inside Studio or a portal app area.', instead: 'crud-set' },
      { when: 'Raw HTML or script fields for custom sections.', instead: 'html-section' },
      { when: 'A KPI dashboard of live numbers.', instead: 'dashboard-canvas' },
    ],
    states: ['loading', 'empty', 'phone', 'rtl'],
    ux: [
      'Content comes from typed fixtures and translation keys only; never raw HTML, scripts or remote assets.',
      'Check the target (site or app) per widget; app parity is not implied by site support.',
      'Each section has one clear call to action; a page has one primary CTA repeated, not a different one per section.',
      'Sections stack to one column on phone and mirror in RTL with logical spacing.',
    ],
    look: [
      'Sections use the portal skin (accent, radius, atmosphere) but keep the type ramp: page title 20px bold role scaled only by the portal theme.',
      'Cards in feature grids stay neutral; meaning goes on icons and badges.',
      'Only the CTA button uses the filled accent; other links are neutral or text buttons.',
    ],
    accessibility: [
      'Each section has a heading in the correct order, with one h1 per page.',
      'Images carry alt text from content, and decorative images are marked decorative.',
      'Animated variants fall back to static content under reduced motion.',
    ],
    examples: {
      do: [
        'A package public page composed of hero split, feature grid, FAQ and contact widgets with translation keys.',
      ],
      dont: [
        'A landing section that embeds a pasted script tag for a third-party widget.',
      ],
    },
    evidence: ['nngroup-heuristics', 'apple-hig-components', 'wcag-22'],
  },
  {
    componentId: 'motion-behaviors',
    useWhen: [
      'Adding a registered, purposeful motion (reveal on scroll, count-up on a metric, hover lift) to a semantic target in a portal: CreativeMotionProvider and CreativeMotionTarget.',
      'Resolving whether motion runs for the current user with resolveCreativeMotion or useCreativeMotion.',
    ],
    avoidWhen: [
      { when: 'Meaning that exists only during the animation (a value visible only mid count-up).' },
      { when: 'Studio data screens, where decoration and motion default off.' },
      { when: 'Feedback about an operation in progress.', instead: 'progress' },
    ],
    states: ['default', 'phone'],
    ux: [
      'Every behavior has a reduced-motion disposition: static end state under prefers-reduced-motion and Save-Data.',
      'Pointer-driven behaviors (tilt, attract) are never the only way to reach content; keyboard and touch see the same end state.',
      'Motion runs once per entry into view, never on a loop that distracts from reading.',
      'Use the subtle intensity in app experiences; expressive is for site hero areas only.',
    ],
    look: [
      'Durations stay short (about 150–400 ms) with standard easing; no bounce on data.',
      'Motion never shifts layout of neighboring content; it animates transform and opacity only.',
    ],
    accessibility: [
      'All motion honors prefers-reduced-motion and offers a pause for anything that runs longer than five seconds.',
      'The final state of the target is in the DOM from the start so screen readers read it without waiting.',
    ],
    examples: {
      do: [
        'Portal stat strip numbers count up once on entry and show the final value instantly under reduced motion.',
      ],
      dont: [
        'Grid rows that slide in one by one every time the list refreshes.',
      ],
    },
    evidence: ['wcag-animation-interactions', 'mdn-save-data', 'material-components'],
  },
  {
    componentId: 'creative-scenes',
    useWhen: [
      'A portal hero or showcase that composes a registered scene (layered hero, product orbit, spatial gallery…) with typed content: CreativeSceneCompositionHost or CreativeSceneRenderer.',
      'Storytelling pages in a site experience where a scene frames semantic landing widgets.',
    ],
    avoidWhen: [
      { when: 'Decorative engines that own semantic content – the content stays in landing widgets.', instead: 'landing-widgets' },
      { when: 'Background decoration without a scene composition.', instead: 'shell-effects' },
      { when: 'Studio or portal app data screens.', instead: 'crud-set' },
    ],
    states: ['loading', 'error', 'phone'],
    ux: [
      'One foreground scene per host; never stack two scenes competing for attention.',
      'Every scene has a no-engine fallback that shows the same content as static semantic widgets.',
      'Use the calm or balanced preset in app experiences; expressive only on site hero areas.',
      'On phone use the simplified projection or the static fallback when the device or connection is constrained.',
    ],
    look: [
      'Scenes follow the portal skin; text over scenes keeps the type ramp and a readable neutral backdrop.',
      'Density stays sparse or normal; dense scenes are not used behind body text.',
    ],
    accessibility: [
      'All content in the scene is available in the semantic fallback with the same headings and links.',
      'Motion pauses under reduced motion, and long-running scenes offer a pause control.',
    ],
    examples: {
      do: [
        'A product portal hero uses the layered hero scene with a static image fallback.',
      ],
      dont: [
        'A 3D globe scene whose labels are the only place the office list appears.',
      ],
    },
    evidence: ['wcag-animation-interactions', 'webgl-best-practices', 'mdn-save-data'],
  },
  {
    componentId: 'visual-engines',
    useWhen: [
      'A creative scene needs a registered Canvas or Three module (particles, vector field, product stage, shader reveal) behind capability and fallback gates: CreativeSceneHost.',
      'Showing a 3D product model or spatial gallery on a public portal page where the device supports it.',
    ],
    avoidWhen: [
      { when: 'User-authored shaders, scripts or unbounded assets.' },
      { when: 'Any data visualization the user must read precisely.', instead: 'chart' },
      { when: 'A simple ambient background that CSS effects can do.', instead: 'shell-effects' },
    ],
    states: ['loading', 'error', 'phone'],
    ux: [
      'Engines load lazily; never import Three eagerly into a route bundle.',
      'The capability resolver picks static or engine-unavailable fallbacks for low-power devices, Save-Data and reduced motion.',
      'Fallbacks keep semantic parity: the same content, labels and links as the running engine.',
      'Long-running engines expose a pause control and pause when off screen or in a background tab.',
    ],
    look: [
      'Default quality is balanced, efficient on phone; maximum quality is opt-in for showcase pages only.',
      'Engine colors follow the portal skin and never use status colors as decoration.',
    ],
    accessibility: [
      'The canvas is aria-hidden or has a text alternative, and all meaningful content is in the semantic fallback.',
      'Motion honors prefers-reduced-motion, and the pause control is keyboard reachable with a visible label.',
    ],
    examples: {
      do: [
        'Product stage loads Three lazily on desktop and shows a static product image on phone with Save-Data.',
      ],
      dont: [
        'A shader field running at full quality behind a login form on every device.',
      ],
    },
    evidence: ['webgl-best-practices', 'mdn-save-data', 'wcag-animation-interactions'],
  },
] as const satisfies readonly BaseComponentUsageCard[];
