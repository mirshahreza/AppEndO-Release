/**
 * Base Components usage guide as data: the page's Usage panel and the assistant
 * (`get_base_component_guide`) read the same cards and the same widget decision rows.
 */
import {
  BASE_COMPONENT_USAGE_CARDS,
  getBaseComponentUsageCard,
} from '../../features/base-components/catalog/usage/baseComponentUsageCards';
import type {
  BaseComponentUsageCard,
  WidgetDecisionRow,
} from '../../features/base-components/catalog/usage/baseComponentUsageTypes';
import { WIDGET_DECISION_ROWS } from '../../features/base-components/catalog/usage/widgetDecisionTable';
import { getCatalogProductionOptions, getCatalogSectionLabel } from './catalogAccess';

const DECISION_ROWS: readonly WidgetDecisionRow[] = WIDGET_DECISION_ROWS;

export type BaseComponentGuideSummary = { componentId: string; label: string; useWhen: string };
export type BaseComponentGuide = {
  componentId: string;
  label: string;
  useWhen: readonly string[];
  avoidWhen: BaseComponentUsageCard['avoidWhen'];
  ux: readonly string[];
  look: readonly string[];
  accessibility: readonly string[];
  examples: BaseComponentUsageCard['examples'];
  /** Props an operator can really set (demo-only options are left out). */
  props: string[];
  decisions: WidgetDecisionRow[];
};

const labelOf = (componentId: string): string => getCatalogSectionLabel(componentId) ?? componentId;

export const listBaseComponentGuides = (): BaseComponentGuideSummary[] =>
  BASE_COMPONENT_USAGE_CARDS.map((card) => ({
    componentId: card.componentId,
    label: labelOf(card.componentId),
    useWhen: card.useWhen[0] ?? '',
  }));

export const getBaseComponentGuide = (componentId: string): BaseComponentGuide | undefined => {
  const card = getBaseComponentUsageCard(componentId);
  if (!card) {
    return undefined;
  }
  return {
    componentId,
    label: labelOf(componentId),
    useWhen: card.useWhen,
    avoidWhen: card.avoidWhen,
    ux: card.ux,
    look: card.look,
    accessibility: card.accessibility,
    examples: card.examples,
    props: [...new Set(getCatalogProductionOptions(componentId).map((option) => option.propPath ?? option.id))],
    decisions: DECISION_ROWS.filter((row) => row.componentId === componentId),
  };
};

export type BaseComponentGuideMatches = {
  decisions: WidgetDecisionRow[];
  components: BaseComponentGuideSummary[];
};

/** Match a task ("pick one of 3 options", "delete confirm") to decision rows and components. */
export const searchBaseComponentGuides = (query: string, limit: number): BaseComponentGuideMatches => {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word.length > 2);
  const scoreOf = (strong: string, weak: string): number => words.reduce((sum, word) => (
    sum + (strong.toLowerCase().includes(word) ? 3 : 0) + (weak.toLowerCase().includes(word) ? 1 : 0)
  ), 0);
  const top = <T>(rows: readonly T[], score: (row: T) => number): T[] => rows
    .map((row) => ({ row, score: score(row) }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map((entry) => entry.row);

  return {
    decisions: top(DECISION_ROWS, (row) => scoreOf(`${row.id} ${row.situation}`, `${row.use.join(' ')} ${row.note ?? ''}`)),
    components: top(BASE_COMPONENT_USAGE_CARDS, (card) => scoreOf(
      `${card.componentId} ${labelOf(card.componentId)}`,
      card.useWhen.join(' '),
    )).map((card) => ({ componentId: card.componentId, label: labelOf(card.componentId), useWhen: card.useWhen[0] ?? '' })),
  };
};
