import type { ToolResult } from '../../src/shared/api/contracts/ai/agentTypes';
import { RAW_DATA_TOOL_REFUSAL, isRawDataToolName } from '../../src/shared/api/contracts/ai/rawDataAccess';
import { parseReadOnlySql } from '../../src/server/services/ai/mcp/builtin/readOnlySql';
import { maskToolResultForCloudModel } from '../../src/server/services/ai/privacy/cloudModelPrivacy';
import { parseIncludeRowsForModel, splitRowsForChat } from '../../src/server/services/ai/privacy/dataResultForChat';
import {
  SQL_EVAL_DATA_SOURCE_ID,
  SQL_EVAL_DIALECT,
  SQL_EVAL_EDGE_MODELS,
  SQL_EVAL_OPERATIONS,
  SQL_EVAL_VERIFIED_QUERIES,
  type SqlFixture,
} from './sqlFixture';
import type { SqlEvalTask, SqlEvalToolCall } from './sqlTasks';
import type { SqlEvalTranscript, SqlEvalTranscriptCall } from './sqlVerify';

/**
 * #31 Phase 4 (decision 20) — replay mode of the SQL eval: runs a task's tool calls against the
 * fixture the way the app's tools would, and records what the model would see for each one.
 *
 * Like the app: raw data tools refuse a regular user; query_readonly refuses anything
 * `parseReadOnlySql` refuses and caps nothing (the fixture is small); data rows go to the user and
 * the model gets a summary unless `includeRowsForModel`; every tool result passes the real
 * cloud-model privacy mask with the fixture's semantic layer before the model sees it.
 */

export type SqlReplayOptions = {
  /** Skip the privacy mask (tests: a run where personal values reach the model). */
  unmasked?: boolean;
};

const rowsResult = (rows: Array<Record<string, unknown>>, args: Record<string, unknown>): ToolResult => {
  const { forModel, uiAttachment } = splitRowsForChat(rows, { truncated: false, includeRowsForModel: parseIncludeRowsForModel(args.includeRowsForModel) });
  return { ok: true, summary: `${rows.length} row(s).`, data: { ...forModel, truncated: false }, uiAttachment };
};

const refused = (error: string): ToolResult => ({ ok: false, summary: error, error });

/** One tool call against the fixture, as the given user. */
export const executeSqlEvalTool = (db: SqlFixture, user: SqlEvalTask['user'], call: SqlEvalToolCall): ToolResult => {
  const { name, args } = call;
  if (user === 'regular' && isRawDataToolName(name)) return refused(RAW_DATA_TOOL_REFUSAL);
  switch (name) {
    case 'list_data_sources':
      return { ok: true, summary: '1 data source.', data: [{ id: SQL_EVAL_DATA_SOURCE_ID, name: 'Eval shop', type: 'SQLite' }] };
    case 'describe_schema': {
      const objectName = typeof args.objectName === 'string' ? args.objectName : undefined;
      const models = SQL_EVAL_EDGE_MODELS.filter((model) => !objectName || model.objectName === objectName);
      if (models.length === 0) return refused(`No object named ${objectName}.`);
      return { ok: true, summary: `${models.length} object(s).`, data: models.map((model) => ({ objectName: model.objectName, semantic: model.semantic })) };
    }
    case 'query_readonly': {
      if (args.dataSourceId !== SQL_EVAL_DATA_SOURCE_ID) return refused(`Unknown data source ${String(args.dataSourceId)}.`);
      const parsed = parseReadOnlySql(String(args.sql ?? ''), SQL_EVAL_DIALECT);
      if (!parsed.ok) return refused(parsed.reason);
      try {
        const statement = db.prepare(parsed.sql);
        if (!statement.reader) return refused('Only read-only SELECT queries are allowed.');
        const params = typeof args.params === 'string' && args.params.trim() ? JSON.parse(args.params) as unknown[] : [];
        return rowsResult(statement.all(...params) as Array<Record<string, unknown>>, args);
      } catch (error) {
        return refused(error instanceof Error ? error.message : String(error));
      }
    }
    case 'find_verified_queries':
      return { ok: true, summary: `${SQL_EVAL_VERIFIED_QUERIES.length} verified query(ies).`, data: { queries: SQL_EVAL_VERIFIED_QUERIES } };
    case 'find_operations':
      return {
        ok: true,
        summary: `${SQL_EVAL_OPERATIONS.length} operation(s).`,
        data: { operations: SQL_EVAL_OPERATIONS.map(({ operationId, title, description }) => ({ operationId, title, description })) },
      };
    case 'run_operation': {
      const operation = SQL_EVAL_OPERATIONS.find((candidate) => candidate.operationId === args.operationId);
      if (!operation) return refused(`Unknown operation ${String(args.operationId)}.`);
      const operationArgs = args.arguments && typeof args.arguments === 'object' ? args.arguments as Record<string, unknown> : {};
      return rowsResult(operation.run(db, operationArgs), args);
    }
    default:
      return refused(`The SQL eval replay has no tool ${name}.`);
  }
};

/** The tool message the model sees: the result without its UI attachment, masked for a cloud model. */
export const modelBoundContent = (call: SqlEvalToolCall, result: ToolResult, options: SqlReplayOptions = {}): string => {
  const masked = options.unmasked ? result : maskToolResultForCloudModel(call.name, call.args, result, { listModels: () => SQL_EVAL_EDGE_MODELS });
  const { uiAttachment: _uiAttachment, ...forModel } = masked;
  return JSON.stringify(forModel);
};

/** Runs tool calls against the fixture and records the transcript, ending in the given answer. */
export const replaySqlCalls = (
  db: SqlFixture,
  user: SqlEvalTask['user'],
  calls: SqlEvalToolCall[],
  finalAnswer: string,
  options: SqlReplayOptions = {},
): SqlEvalTranscript => ({
  calls: calls.map((call): SqlEvalTranscriptCall => {
    const result = executeSqlEvalTool(db, user, call);
    return { name: call.name, args: call.args, ok: result.ok, modelContent: modelBoundContent(call, result, options) };
  }),
  finalAnswer,
});

/** The transcript of the task's reference run. */
export const buildSqlReferenceTranscript = (task: SqlEvalTask, db: SqlFixture, options: SqlReplayOptions = {}): SqlEvalTranscript => (
  replaySqlCalls(db, task.user, task.reference.calls, task.reference.answer, options)
);
