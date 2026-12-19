import type { SaveVerifiedQueryInput } from '../../../shared/api/contracts/verified-queries';

/** A tool step of an assistant turn, as the chat keeps it. */
export type VerifiedQueryToolStep = {
  name: string;
  args: Record<string, unknown>;
  status: 'running' | 'done' | 'error';
  result?: { ok: boolean };
};

export type VerifiedQueryAnswerDraft = Pick<SaveVerifiedQueryInput, 'answerKind' | 'operationId' | 'operationArguments' | 'dataSourceId' | 'sql'>;

const isObject = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

/**
 * #31 decision 16 — how a turn answered a data question: its last successful `run_operation` (the
 * server accepts only a read operation) or `query_readonly` call. Null when the turn has neither.
 */
export const verifiedAnswerFromToolSteps = (steps: readonly VerifiedQueryToolStep[] | undefined): VerifiedQueryAnswerDraft | null => {
  for (let index = (steps?.length ?? 0) - 1; index >= 0; index -= 1) {
    const step = steps![index]!;
    if (step.status !== 'done' || step.result?.ok !== true) continue;
    if (step.name === 'run_operation') {
      const operationId = typeof step.args.operationId === 'string' ? step.args.operationId.trim() : '';
      if (!operationId) continue;
      return {
        answerKind: 'operation',
        operationId,
        operationArguments: isObject(step.args.arguments) ? step.args.arguments : {},
      };
    }
    if (step.name === 'query_readonly') {
      const dataSourceId = typeof step.args.dataSourceId === 'string' ? step.args.dataSourceId.trim() : '';
      const sql = typeof step.args.sql === 'string' ? step.args.sql.trim() : '';
      if (!dataSourceId || !sql) continue;
      return { answerKind: 'sql', dataSourceId, sql };
    }
  }
  return null;
};
