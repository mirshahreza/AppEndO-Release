import type { BaseComponentEvidence } from '../baseComponentOptionTypes';
import {
  BASE_COMPONENT_USAGE_STATES,
  type BaseComponentUsageCard,
  type WidgetDecisionRow,
} from './baseComponentUsageTypes';

export type UsageCardIssue = {
  code:
    | 'missing-card'
    | 'unknown-component'
    | 'duplicate-card'
    | 'thin-card'
    | 'unknown-state'
    | 'unknown-evidence'
    | 'unknown-alternative'
    | 'non-english-text'
    | 'unknown-decision-component'
    | 'duplicate-decision-row';
  path: string;
  message: string;
};

/** Minimum entries per field: a card that is thinner than this does not pass the touchstone. */
export const USAGE_CARD_MINIMUMS = {
  useWhen: 1,
  avoidWhen: 1,
  states: 2,
  ux: 2,
  look: 2,
  accessibility: 1,
  examplesDo: 1,
  examplesDont: 1,
  evidence: 1,
} as const;

const NON_ENGLISH_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

const cardTexts = (card: BaseComponentUsageCard): string[] => [
  ...card.useWhen,
  ...card.avoidWhen.map((rule) => rule.when),
  ...card.ux,
  ...card.look,
  ...card.accessibility,
  ...card.examples.do,
  ...card.examples.dont,
];

export function validateBaseComponentUsageCards(input: {
  componentIds: readonly string[];
  evidence: readonly BaseComponentEvidence[];
  cards: readonly BaseComponentUsageCard[];
  decisionRows: readonly WidgetDecisionRow[];
}): UsageCardIssue[] {
  const issues: UsageCardIssue[] = [];
  const componentIds = new Set(input.componentIds);
  const evidenceIds = new Set(input.evidence.map((entry) => entry.id));
  const states = new Set<string>(BASE_COMPONENT_USAGE_STATES);
  const seen = new Set<string>();

  for (const card of input.cards) {
    const path = `usage.${card.componentId}`;
    if (seen.has(card.componentId)) {
      issues.push({ code: 'duplicate-card', path, message: 'More than one usage card for this component.' });
    }
    seen.add(card.componentId);
    if (!componentIds.has(card.componentId)) {
      issues.push({ code: 'unknown-component', path, message: 'Card names a component that is not in the catalog.' });
    }

    const counts = {
      useWhen: card.useWhen.length,
      avoidWhen: card.avoidWhen.length,
      states: card.states.length,
      ux: card.ux.length,
      look: card.look.length,
      accessibility: card.accessibility.length,
      examplesDo: card.examples.do.length,
      examplesDont: card.examples.dont.length,
      evidence: card.evidence.length,
    };
    for (const [field, minimum] of Object.entries(USAGE_CARD_MINIMUMS)) {
      if (counts[field as keyof typeof counts] < minimum) {
        issues.push({ code: 'thin-card', path: `${path}.${field}`, message: `Needs at least ${minimum} entr${minimum === 1 ? 'y' : 'ies'}.` });
      }
    }
    if (cardTexts(card).some((text) => text.trim().length < 12)) {
      issues.push({ code: 'thin-card', path, message: 'Every rule is a full sentence, not a fragment.' });
    }
    for (const state of card.states) {
      if (!states.has(state)) {
        issues.push({ code: 'unknown-state', path: `${path}.states`, message: `Unknown state "${state}".` });
      }
    }
    for (const id of card.evidence) {
      if (!evidenceIds.has(id)) {
        issues.push({ code: 'unknown-evidence', path: `${path}.evidence`, message: `Evidence "${id}" is not in the registry.` });
      }
    }
    for (const rule of card.avoidWhen) {
      if (rule.instead && (!componentIds.has(rule.instead) || rule.instead === card.componentId)) {
        issues.push({ code: 'unknown-alternative', path: `${path}.avoidWhen`, message: `Alternative "${rule.instead}" is not another catalog component.` });
      }
    }
    if (cardTexts(card).some((text) => NON_ENGLISH_SCRIPT.test(text))) {
      issues.push({ code: 'non-english-text', path, message: 'Production source copy is English only.' });
    }
  }

  for (const id of input.componentIds) {
    if (!seen.has(id)) {
      issues.push({ code: 'missing-card', path: `usage.${id}`, message: 'Catalog component has no usage card.' });
    }
  }

  const rowIds = new Set<string>();
  for (const row of input.decisionRows) {
    if (rowIds.has(row.id)) {
      issues.push({ code: 'duplicate-decision-row', path: `decision.${row.id}`, message: 'Duplicate decision row id.' });
    }
    rowIds.add(row.id);
    if (!componentIds.has(row.componentId)) {
      issues.push({ code: 'unknown-decision-component', path: `decision.${row.id}`, message: `Component "${row.componentId}" is not in the catalog.` });
    }
  }

  return issues;
}
