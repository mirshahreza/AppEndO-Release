import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #31 decision 28 — description contract of ai-cost.routes.ts: the AI cost dashboard and budget
 * rules (admins) and the caller's own AI usage (every signed-in user). Amounts are in micros
 * (millionths of the currency), from the models' prices in Settings → AI Models.
 */

const day = (what: string) => ({
  type: 'string',
  description: `${what} day of the range, YYYY-MM-DD (UTC), included. Default: the last 30 days up to today.`,
}) as const;

const RANGE_INPUT = {
  type: 'object',
  properties: { from: day('First'), to: day('Last') },
  additionalProperties: false,
} as const;

const TOTALS = 'calls, inputTokens, outputTokens, cachedInputTokens and costMicros (cost in millionths of the currency)';

export const AI_COST_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.aiCost.summary', {
    routes: [{ method: 'GET', path: '/api/ai/cost' }],
    summary: 'Shows what the AI assistant cost in a date range: totals, by user, by role, by model, by kind of work, and the runs that cost the most.',
    purpose: 'Answer questions such as "how much did the assistant cost this month?", "who used the most AI?" or "which model costs the most?". For admins. Models with no price in Settings count as 0 and are marked.',
    input: RANGE_INPUT,
    output: {
      fields: [
        { name: 'summary.from', description: 'First day of the range (YYYY-MM-DD).' },
        { name: 'summary.to', description: 'Last day of the range (YYYY-MM-DD).' },
        { name: 'summary.currency', description: 'Currency of the amounts (from the model prices; USD when none is set).' },
        { name: 'summary.totals', description: `Totals of the range: ${TOTALS}.` },
        { name: 'summary.byUser', description: `One row per user: key (user id), label (user name) and ${TOTALS}.` },
        { name: 'summary.byRole', description: `One row per role: key (role name) and ${TOTALS}. A call by a user with two roles counts under both.` },
        { name: 'summary.byModel', description: `One row per model: key (Settings model id), label (model name), priced (false when the model has no price) and ${TOTALS}.` },
        { name: 'summary.byKind', description: `One row per kind of work (chat, coding, sql, workflow, draft:<task>, embedding, summary, enrichment, other): key and ${TOTALS}.` },
        { name: 'summary.topRuns', description: `The assistant runs that cost the most: runKey, userId, userLabel, chatSessionId, kind, firstAt, lastAt and ${TOTALS}.` },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiCost.budgets.list', {
    routes: [{ method: 'GET', path: '/api/ai/budgets' }],
    summary: 'Lists the AI budget rules: how much each user or role may spend on the assistant per day, week or month.',
    purpose: 'Answer "what AI budgets are set?" or check a user\'s or role\'s limit before changing it. For admins.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'rules', description: 'The budget rules: id, scope (user or role), target (user id or role name), period (day, week or month) and limitMicros.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.aiCost.budgets.replace', {
    routes: [{ method: 'PUT', path: '/api/ai/budgets' }],
    summary: 'Replaces the AI budget rules that limit what a user or role may spend on the assistant per day, week or month.',
    purpose: 'Set, change or remove AI spending limits per user or role. Send the whole list: rules left out are removed. When a user\'s spend in the period reaches a limit, the assistant stops politely for them and admins are notified once. For admins.',
    input: {
      type: 'object',
      properties: {
        rules: {
          type: 'array',
          description: 'The complete list of budget rules, at most 200 (empty removes all budgets). Each rule is an object: '
            + 'id (lowercase letters, numbers and dashes, unique), '
            + 'scope ("user": one user\'s spend, or "role": the spend of every user with the role), '
            + 'target (the user id for scope user, the role name for scope role), '
            + 'period ("day", "week" or "month", in UTC; a week starts on Monday) and '
            + 'limitMicros (integer above 0: the most that may be spent in one period, in millionths of the currency; 10 USD = 10000000). '
            + 'One rule per scope, target and period.',
        },
      },
      required: ['rules'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'rules', description: 'The saved budget rules.' }] },
    risk: 'write',
  }),
  coreOperation('core.aiCost.myUsage', {
    routes: [{ method: 'GET', path: '/api/ai/my-usage' }],
    summary: 'Shows the current user\'s own AI assistant usage and cost in a date range, and the budgets that apply to them.',
    purpose: 'Answer "how much AI have I used?" or "how much of my AI budget is left?". Only the caller\'s own usage is returned.',
    input: RANGE_INPUT,
    output: {
      fields: [
        { name: 'usage.from', description: 'First day of the range (YYYY-MM-DD).' },
        { name: 'usage.to', description: 'Last day of the range (YYYY-MM-DD).' },
        { name: 'usage.currency', description: 'Currency of the amounts.' },
        { name: 'usage.totals', description: `The caller's totals: ${TOTALS}.` },
        { name: 'usage.byKind', description: `The caller's usage per kind of work: key and ${TOTALS}.` },
        { name: 'usage.budgets', description: 'The budgets that apply to the caller: period, scope, limitMicros and spentMicros in the current period.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
];
