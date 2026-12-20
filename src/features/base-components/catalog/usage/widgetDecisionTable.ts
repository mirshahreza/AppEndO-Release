import type { WidgetDecisionRow } from './baseComponentUsageTypes';

/**
 * Widget decision table (#116, ui-design-system.md §8): the shape of the data / task → component.
 * Each row points at the catalog component whose usage card holds the full rules.
 * The Markdown table in the standard is generated from these rows (`npm run docs:widget-decision-table`).
 */
export const WIDGET_DECISION_ROWS = [
  { id: 'exclusive-few', situation: '2–5 mutually exclusive options, all worth seeing', componentId: 'choice-fields', use: ['UiRadioGroup'], not: 'Select (hides the choices)' },
  { id: 'peer-modes', situation: '2–4 short peer modes or views of the same content', componentId: 'segmented-control', use: ['UiSegmentedControl'], not: 'Tabs for a mode switch; radio list' },
  { id: 'exclusive-medium', situation: '6–15 options', componentId: 'selection-fields', use: ['UiSelect'], not: 'Radio list' },
  { id: 'exclusive-many', situation: 'More than 15 options, or options from the server', componentId: 'selection-fields', use: ['UiCombobox'], note: 'searchable', not: 'Plain select' },
  { id: 'hierarchy', situation: 'Hierarchical options', componentId: 'tree-select', use: ['UiTreeSelect'], not: 'Flattened select' },
  { id: 'toggle-immediate', situation: 'On/off that applies **immediately**', componentId: 'choice-fields', use: ['UiSwitch'], not: 'Checkbox' },
  { id: 'toggle-on-save', situation: "On/off saved with the form's Save", componentId: 'choice-fields', use: ['UiCheckbox'], not: 'Switch' },
  { id: 'independent-choices', situation: 'Several independent on/off choices', componentId: 'choice-fields', use: ['UiCheckboxChoiceGroup'], not: 'Multi-select dropdown when ≤ 7' },
  { id: 'described-choice', situation: 'Choice where each option needs a description or picture', componentId: 'choice-fields', use: ['UiOptionCardGroup'], not: 'Radio with long labels' },
  { id: 'peer-views', situation: 'Peer views of one object', componentId: 'tabs', use: ['UiTabs'], note: '≤ 7 tabs', not: 'Accordion, nested tabs' },
  { id: 'many-records', situation: 'More than ~20 records with comparable columns', componentId: 'crud-set', use: ['AppTableGrid', 'CrudSet'], not: 'Card grid' },
  { id: 'few-rich-items', situation: 'Few rich, visual items (≤ ~20, images or status at a glance)', componentId: 'responsive-card-grid', use: ['Card grid'], not: 'Table' },
  { id: 'quick-edit', situation: 'Quick edit of a few fields without leaving the page', componentId: 'create-edit', use: ['AppDialogShell', 'CrudSet edit'], not: 'Full page' },
  { id: 'read-only-details', situation: 'Read-only details beside a list or editor', componentId: 'edit-view', use: ['Inspector rail'], note: 'ui-inspector-rail.md', not: 'Dialog' },
  { id: 'long-task', situation: 'Long or multi-step task', componentId: 'wizard', use: ['Page', 'StepWizardShell'], note: 'wizard when steps depend on each other', not: 'One giant dialog' },
  { id: 'destructive', situation: 'Delete or other destructive action', componentId: 'confirm', use: ['ConfirmDialogShell'], note: 'names the item; danger button; focus starts on Cancel', not: 'Silent delete, browser `confirm()`' },
  { id: 'nothing-to-show', situation: 'Nothing to show', componentId: 'loading-error-empty', use: ['SectionEmptyState'], note: 'with the next action', not: 'Blank area, a lone dash' },
  { id: 'trend', situation: 'Trend over time', componentId: 'chart', use: ['UiLineChart'], not: 'Pie' },
  { id: 'compare-categories', situation: 'Compare categories', componentId: 'chart', use: ['UiBarChart'], not: 'Line' },
  { id: 'share-of-whole', situation: 'Share of a whole, ≤ 5 parts', componentId: 'chart', use: ['UiPieChart'], note: 'pie or donut', not: 'Pie with more than 5 slices' },
] as const satisfies readonly WidgetDecisionRow[];

export const WIDGET_DECISION_TABLE_BEGIN = '<!-- widget-decision-table:begin (generated from widgetDecisionTable.ts) -->';
export const WIDGET_DECISION_TABLE_END = '<!-- widget-decision-table:end -->';

const code = (name: string) => (/^[A-Z][A-Za-z]+$/.test(name) ? `\`${name}\`` : name);

/** Markdown table for ui-design-system.md §8, between the begin / end markers. */
export function renderWidgetDecisionTableMarkdown(
  rows: readonly WidgetDecisionRow[] = WIDGET_DECISION_ROWS,
): string {
  const lines = ['| Situation | Use | Not |', '|---|---|---|'];
  for (const row of rows) {
    const use = row.use.map(code).join(' / ') + (row.note ? ` (${row.note})` : '');
    lines.push(`| ${row.situation} | ${use} | ${row.not} |`);
  }
  return [WIDGET_DECISION_TABLE_BEGIN, ...lines, WIDGET_DECISION_TABLE_END].join('\n');
}
