import { AsyncLocalStorage } from 'node:async_hooks';
import type { Request } from 'express';

type RecordEventRequestScope = {
  req: Request;
  source?: 'patch' | 'workflow' | 'status-log';
  workflowInstanceId?: string;
  workflowWorkItemId?: string;
  agentRunId?: string;
  /** #31 — chat session of the assistant run that made this request. */
  agentChatSessionId?: number;
};

export const recordEventRequestAls = new AsyncLocalStorage<RecordEventRequestScope>();

export const getRecordEventRequestScope = (): RecordEventRequestScope | undefined => (
  recordEventRequestAls.getStore()
);

const runWithRecordEventRequestScope = <T>(
  scope: RecordEventRequestScope,
  fn: () => T,
): T => recordEventRequestAls.run(scope, fn);
