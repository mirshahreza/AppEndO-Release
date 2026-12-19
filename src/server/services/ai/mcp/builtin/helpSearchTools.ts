import type { NativeToolDefinition } from '../../../../../core/ai/tools/ToolRegistry';
import type { ToolExecutionContext } from '../../../../../core/ai/agent/types';
import type { FunctionDocAccessPrincipal } from '../../../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { searchHelp } from '../../../api-catalog/helpSearchService';

/**
 * #321 phase 3 — search_help: answer how-to questions from product docs, in-app help strings,
 * and operation descriptions. Results include a reference path; tool output is data for the model.
 */

export const SEARCH_HELP_TOOL_NAME = 'search_help';

const anonymousPrincipal: FunctionDocAccessPrincipal = { isAdmin: false, roles: [], isAuthenticated: false };

export const executeSearchHelp = async (
  args: Record<string, unknown>,
  context?: ToolExecutionContext,
) => {
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  if (!query) {
    return { ok: false as const, summary: 'query is required: the user\'s how-to question.', error: 'missing_query' };
  }
  const limit = typeof args.limit === 'number' ? args.limit : undefined;
  const principal = context?.docAccessPrincipal ?? anonymousPrincipal;
  const { hits, loggedGap } = await searchHelp(query, principal, {
    actorUserId: context?.actorUserId,
    limit,
  });
  return {
    ok: true as const,
    summary: hits.length > 0
      ? `Found ${hits.length} help excerpt(s) for "${query}". Cite the reference in your answer.`
      : loggedGap
        ? `No help excerpt matched "${query}". The question was logged so we can improve docs.`
        : `No help excerpt matched "${query}".`,
    data: { query, items: hits, loggedGap },
  };
};

export const createHelpSearchTools = (): NativeToolDefinition[] => [
  {
    name: SEARCH_HELP_TOOL_NAME,
    description: 'Search product documentation and in-app help for how-to answers (not for running actions — use find_operations for that). Returns excerpts with references (doc path, culture key, or operation id). Only sources the user is allowed to read are included. Use when the user asks how something works or how to do something in the UI.',
    group: 'openapi',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'The user\'s how-to or documentation question, in any language.' },
        limit: { type: 'number', description: 'Maximum excerpts (1-10, default 10).' },
      },
      required: ['query'],
    },
    execute: async (args, context) => executeSearchHelp(args, context),
  },
];