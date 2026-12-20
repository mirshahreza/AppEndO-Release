/**
 * Writes the widget decision table into docs/standards/ui-design-system.md §8 from
 * src/features/base-components/catalog/usage/widgetDecisionTable.ts (#116 step 2a).
 *
 * Usage: npm run docs:widget-decision-table
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  renderWidgetDecisionTableMarkdown,
  WIDGET_DECISION_TABLE_BEGIN,
  WIDGET_DECISION_TABLE_END,
} from '../../src/features/base-components/catalog/usage/widgetDecisionTable';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const UI_DESIGN_SYSTEM_DOC = path.join(repoRoot, 'docs/standards/ui-design-system.md');

export function replaceWidgetDecisionTable(markdown: string): string {
  const begin = markdown.indexOf(WIDGET_DECISION_TABLE_BEGIN);
  const end = markdown.indexOf(WIDGET_DECISION_TABLE_END);
  if (begin < 0 || end < begin) {
    throw new Error('widget decision table markers not found in ui-design-system.md');
  }
  return (
    markdown.slice(0, begin) +
    renderWidgetDecisionTableMarkdown() +
    markdown.slice(end + WIDGET_DECISION_TABLE_END.length)
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const current = fs.readFileSync(UI_DESIGN_SYSTEM_DOC, 'utf8');
  const next = replaceWidgetDecisionTable(current);
  if (next === current) {
    console.log('[docs:widget-decision-table] up to date');
  } else {
    fs.writeFileSync(UI_DESIGN_SYSTEM_DOC, next);
    console.log('[docs:widget-decision-table] updated docs/standards/ui-design-system.md');
  }
}
