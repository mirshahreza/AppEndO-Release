import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BASE_COMPONENT_CATALOG } from '../baseComponentCatalog';
import { BASE_COMPONENT_USAGE_CARDS } from '../usage/baseComponentUsageCards';
import { validateBaseComponentUsageCards } from '../usage/validateBaseComponentUsageCards';
import { renderWidgetDecisionTableMarkdown, WIDGET_DECISION_ROWS } from '../usage/widgetDecisionTable';

describe('Base Components usage cards (#116 step 2a)', () => {
  it('every catalog component has one complete, evidenced usage card', () => {
    const issues = validateBaseComponentUsageCards({
      componentIds: BASE_COMPONENT_CATALOG.components.map((component) => component.id),
      evidence: BASE_COMPONENT_CATALOG.evidence,
      cards: BASE_COMPONENT_USAGE_CARDS,
      decisionRows: WIDGET_DECISION_ROWS,
    });
    expect(issues).toEqual([]);
  });

  it('the decision table in ui-design-system.md is generated from widgetDecisionTable.ts', () => {
    const doc = fs.readFileSync(path.resolve('docs/standards/ui-design-system.md'), 'utf8');
    expect(doc, 'run npm run docs:widget-decision-table').toContain(renderWidgetDecisionTableMarkdown());
  });
});
