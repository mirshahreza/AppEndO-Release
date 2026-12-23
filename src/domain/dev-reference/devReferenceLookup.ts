/**
 * Developer Reference as data: the page and the assistant (`get_sandbox_reference`) read the same
 * topics and snippets, so both always say the same thing about the Server Function sandbox.
 */
import {
  ASYNC_HANDLER_SNIPPET,
  AUTH_USAGE_SNIPPET,
  CONNECTORS_BRIDGE_SNIPPET,
  CONSOLE_LOGGING_SNIPPET,
  CRUD_HANDLER_SNIPPET,
  CTX_USAGE_SNIPPET,
  DB_DATA_SOURCE_SNIPPET,
  DB_QUERY_USAGE_SNIPPET,
  ENGINE_TYPES_SNIPPET,
  GLOBALS_OVERVIEW_SNIPPET,
  HANDLER_TEMPLATE,
  INJECTABLE_SNIPPET_ENTRIES,
  PACKAGE_API_SNIPPET,
  REGEX_ERROR_SNIPPET,
  REGEX_USAGE_SNIPPET,
  REQ_BODY_SNIPPET,
  REQ_QUERY_SNIPPET,
  RES_PATTERNS_SNIPPET,
  RESPONSE_CONTRACT_SNIPPET,
  ROLE_GUARD_SNIPPET,
  SANDBOX_LIMITS,
  SCHEMA_FORMATS_SNIPPET,
  SCHEMA_USAGE_SNIPPET,
  SERVER_UTILITY_TOPICS,
  TYPESCRIPT_TYPES_SNIPPET,
  WORKFLOW_AI_SCHEMA_SNIPPET,
  WORKFLOW_BRIDGE_SNIPPET,
  WORKFLOW_REGEX_SNIPPET,
  type ServerUtilityTopicId,
} from './devReferenceTopics';

const TOPIC_SNIPPETS: Record<ServerUtilityTopicId, readonly string[]> = {
  overview: [GLOBALS_OVERVIEW_SNIPPET],
  'typescript-types': [TYPESCRIPT_TYPES_SNIPPET],
  'security-limits': [SANDBOX_LIMITS.map((limit) => `${limit.label}: ${limit.value}`).join('\n')],
  'engine-types': [ENGINE_TYPES_SNIPPET],
  'regex-match': [REGEX_USAGE_SNIPPET],
  'regex-errors': [REGEX_ERROR_SNIPPET],
  'validate-schema': [SCHEMA_USAGE_SNIPPET],
  'schema-formats': [SCHEMA_FORMATS_SNIPPET],
  'req-body': [REQ_BODY_SNIPPET],
  'req-query': [REQ_QUERY_SNIPPET],
  'req-auth': [AUTH_USAGE_SNIPPET],
  'role-guard': [ROLE_GUARD_SNIPPET],
  'session-ctx': [CTX_USAGE_SNIPPET],
  'res-patterns': [RES_PATTERNS_SNIPPET],
  'response-contract': [RESPONSE_CONTRACT_SNIPPET],
  'db-query': [DB_QUERY_USAGE_SNIPPET],
  'db-data-source': [DB_DATA_SOURCE_SNIPPET],
  'workflow-bridge': [WORKFLOW_BRIDGE_SNIPPET],
  'connectors-bridge': [CONNECTORS_BRIDGE_SNIPPET],
  'async-handler': [ASYNC_HANDLER_SNIPPET],
  'console-logging': [CONSOLE_LOGGING_SNIPPET],
  'injectable-snippets': INJECTABLE_SNIPPET_ENTRIES.map((entry) => `// ${entry.label}\n${entry.body}`),
  'handler-playground': [HANDLER_TEMPLATE],
  'handler-crud': [CRUD_HANDLER_SNIPPET],
  'workflow-regex': [WORKFLOW_REGEX_SNIPPET],
  'workflow-ai-schema': [WORKFLOW_AI_SCHEMA_SNIPPET],
  'package-api': [PACKAGE_API_SNIPPET],
};

export type DevReferenceTopicSummary = { id: string; label: string; description: string };
export type DevReferenceTopicDetail = DevReferenceTopicSummary & { snippets: readonly string[] };

export const listDevReferenceTopics = (): DevReferenceTopicSummary[] =>
  SERVER_UTILITY_TOPICS.map(({ id, label, description }) => ({ id, label, description }));

export const getDevReferenceTopic = (topicId: string): DevReferenceTopicDetail | undefined => {
  const topic = SERVER_UTILITY_TOPICS.find((entry) => entry.id === topicId);
  return topic
    ? { id: topic.id, label: topic.label, description: topic.description, snippets: TOPIC_SNIPPETS[topic.id] }
    : undefined;
};

/** Topics that contain the most query words; id and label count more than the snippet text. */
export const searchDevReferenceTopics = (query: string, limit: number): DevReferenceTopicDetail[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return SERVER_UTILITY_TOPICS
    .map((topic) => {
      const title = `${topic.id} ${topic.label}`.toLowerCase();
      const body = `${topic.description} ${TOPIC_SNIPPETS[topic.id].join(' ')}`.toLowerCase();
      const score = words.reduce((sum, word) => (
        sum + (title.includes(word) ? 3 : 0) + (body.includes(word) ? 1 : 0)
      ), 0);
      return { id: topic.id, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map((entry) => getDevReferenceTopic(entry.id)!);
};
