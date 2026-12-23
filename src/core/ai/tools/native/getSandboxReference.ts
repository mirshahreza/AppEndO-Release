import {
  getDevReferenceTopic,
  listDevReferenceTopics,
  searchDevReferenceTopics,
} from '../../../../domain/dev-reference/devReferenceLookup';
import {
  BLOCKED_GLOBALS,
  GLOBALS_REFERENCE,
  SANDBOX_LIMITS,
} from '../../../../domain/dev-reference/devReferenceTopics';
import type { NativeToolDefinition } from '../ToolRegistry';

export const GET_SANDBOX_REFERENCE_TOOL_NAME = 'get_sandbox_reference';

const MAX_MATCHES = 3;

export const getSandboxReferenceTool: NativeToolDefinition = {
  name: GET_SANDBOX_REFERENCE_TOOL_NAME,
  description: 'Reads the Developer Reference (Studio page dev-reference) for Server Function code: sandbox globals, req/res, db.query, auth and role guards, util.*, workflow and connector bridges, limits, and ready snippets. Call before drafting or changing a Server Function. Pass topic for one topic, query to search, or nothing for globals, limits and the topic list.',
  group: 'standards',
  parameters: {
    type: 'object',
    properties: {
      topic: { type: 'string', description: 'Topic id from the list, e.g. db-query, role-guard, response-contract, handler-crud.' },
      query: { type: 'string', description: 'English search words, e.g. "validate body" or "start workflow".' },
    },
  },
  execute: async (args) => {
    const topicId = typeof args.topic === 'string' ? args.topic.trim() : '';
    const query = typeof args.query === 'string' ? args.query.trim() : '';

    if (topicId) {
      const topic = getDevReferenceTopic(topicId);
      return topic
        ? { ok: true, summary: `Loaded Developer Reference topic "${topic.label}".`, data: topic }
        : {
          ok: false,
          summary: `Developer Reference topic "${topicId}" was not found. Call without arguments for the list of ids.`,
          error: 'topic_not_found',
        };
    }

    if (query) {
      const topics = searchDevReferenceTopics(query, MAX_MATCHES);
      return {
        ok: true,
        summary: topics.length > 0
          ? `Found ${topics.length} Developer Reference topic(s) for "${query}".`
          : `No Developer Reference topic matched "${query}". Call without arguments for the list.`,
        data: { topics },
      };
    }

    const topics = listDevReferenceTopics();
    return {
      ok: true,
      summary: `Sandbox globals, limits and ${topics.length} Developer Reference topics.`,
      data: { globals: GLOBALS_REFERENCE, blockedGlobals: BLOCKED_GLOBALS, limits: SANDBOX_LIMITS, topics },
    };
  },
};
