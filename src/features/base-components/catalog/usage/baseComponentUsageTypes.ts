/**
 * Widget usage cards (#116 step 2a). One card per Base Component is the single source of
 * "use when / avoid when" plus the UX, look and accessibility rules the touchstone checks.
 * Canonical prose: docs/standards/ui-design-system.md §8 (the decision table there is generated
 * from WIDGET_DECISION_ROWS; run `npm run docs:widget-decision-table`).
 */

/** States a component must render correctly; the review rubric checks each one. */
export const BASE_COMPONENT_USAGE_STATES = [
  'default',
  'hover',
  'focus',
  'pressed',
  'selected',
  'disabled',
  'read-only',
  'invalid',
  'loading',
  'empty',
  'error',
  'overflow',
  'phone',
  'rtl',
] as const;

export type BaseComponentUsageState = (typeof BASE_COMPONENT_USAGE_STATES)[number];

export type BaseComponentAvoidRule = {
  /** The situation where this component is the wrong choice. */
  when: string;
  /** Catalog component id to use instead, when there is one. */
  instead?: string;
};

export type BaseComponentUsageCard = {
  componentId: string;
  /** Tasks and data shapes this component is the right choice for. */
  useWhen: readonly string[];
  /** Wrong uses, each with the alternative when one exists. */
  avoidWhen: readonly BaseComponentAvoidRule[];
  /** States the component must render (beyond `default`). */
  states: readonly BaseComponentUsageState[];
  /** Behavior: interaction, keyboard, copy, phone and RTL rules. */
  ux: readonly string[];
  /** Look: size, density, spacing, where color may and may not go (ui-design-system.md). */
  look: readonly string[];
  /** Accessibility: name, role, contrast, focus, target size. */
  accessibility: readonly string[];
  /** Short do / don't examples in AppEndO terms. */
  examples: {
    do: readonly string[];
    dont: readonly string[];
  };
  /** Ids from BASE_COMPONENT_EVIDENCE_REGISTRY that back the rules above. */
  evidence: readonly string[];
};

/** One row of the widget decision table (data shape / task → component). */
export type WidgetDecisionRow = {
  id: string;
  situation: string;
  /** Catalog component id that owns the recommended control. */
  componentId: string;
  /** Public export(s) to name in the table, e.g. `UiSwitch`. */
  use: readonly string[];
  /** Short note on the choice (limits like "≤ 4 short labels"). */
  note?: string;
  /** What not to use for this situation. */
  not: string;
};
