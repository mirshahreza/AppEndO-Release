import type { NativeToolDefinition } from '../../../../../core/ai/tools/ToolRegistry';
import type { ToolExecutionContext } from '../../../../../core/ai/agent/types';
import type { FunctionDocAccessPrincipal } from '../../../../../shared/api/openapi/buildManagedFunctionOpenApi';
import {
  getVerifiedQueriesService,
  MAX_VERIFIED_QUERY_RESULTS,
  type VerifiedQueriesService,
} from '../../../api-catalog/verifiedQueries.service';

/**
 * #31 decision 16 — the assistant looks for a verified query before it answers a data question,
 * and reuses its answer with the arguments adapted. Every user has this tool; what it returns is
 * limited to what the user may use (see verifiedQueries.service.ts).
 */

export const FIND_VERIFIED_QUERIES_TOOL_NAME = 'find_verified_queries';

const anonymousPrincipal: FunctionDocAccessPrincipal = { isAdmin: false, roles: [], isAuthenticated: false };

export const executeFindVerifiedQueries = async (
  args: Record<string, unknown>,
  context?: ToolExecutionContext,
  service: VerifiedQueriesService = getVerifiedQueriesService(),
) => {
  const question = typeof args.question === 'string' ? args.question.trim() : '';
  if (!question) {
    return { ok: false as const, summary: 'question is required: the user\'s data question in their own words.', error: 'missing_question' };
  }
  const limit = typeof args.limit === 'number' ? args.limit : undefined;
  const items = await service.find(question, {
    userId: context?.actorUserId ?? 0,
    principal: context?.docAccessPrincipal ?? anonymousPrincipal,
  }, limit);
  return {
    ok: true as const,
    summary: items.length > 0
      ? `Found ${items.length} verified quer${items.length === 1 ? 'y' : 'ies'} for "${question}". Reuse the closest answer, adapting only its arguments (dates, names, filters) to this question.`
      : `No verified query matches "${question}". That is normal and says nothing about the data: now call find_operations, then run_operation, and answer from its result.`,
    data: { items },
  };
};

export const createVerifiedQueryTools = (): NativeToolDefinition[] => [
  {
    name: FIND_VERIFIED_QUERIES_TOOL_NAME,
    description: 'For any question about data (counts, totals, lists, reports), call this first: it returns verified queries — questions answered correctly before, each with how it was answered (kind operation: an operationId and arguments for run_operation; kind sql: a dataSourceId and SQL for query_readonly). When one matches, reuse its answer and adapt only the arguments (dates, names, filters) to the new question; the answers returned are already checked for this user. When none matches, answer with find_operations / run_operation as usual.',
    group: 'openapi',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'The user\'s data question in their own words (any language).' },
        limit: { type: 'number', description: `Maximum results (1-${MAX_VERIFIED_QUERY_RESULTS}, default 3).` },
      },
      required: ['question'],
    },
    execute: async (args, context) => executeFindVerifiedQueries(args, context),
  },
];
