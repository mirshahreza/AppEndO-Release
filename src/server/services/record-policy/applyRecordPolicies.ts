import type { WhereOptions } from 'sequelize';
import type { EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import type { RecordPolicyAction } from '../../../shared/api/contracts/record-policy';
import type { EdgeApiOperation } from '../../../shared/api/contracts/data-api/types';
import { listEnabledRecordPoliciesForModel } from './recordPolicyStore';
import {
  compileOperationScopeTreeToWhere,
  recordMatchesSimpleWhere,
} from './policyCompiler';
import { mergeWhereAnd } from './whereMerge';
import { logRecordPolicyDeny } from './recordPolicyDenyLog';
import type { SessionScopeSnapshot } from './sessionScope.service';
import { sessionBypassesRecordScope } from './recordScopeBypass';

const KIND_TO_ACTION: Record<string, RecordPolicyAction | null> = {
  list: 'list',
  getOne: 'read',
  lookup: 'read',
  create: 'create',
  update: 'update',
  patch: 'update',
  delete: 'delete',
  routine: null,
  pivot: 'list',
};

export const mapOperationKindToRecordPolicyAction = (
  kind: EdgeApiOperation['kind'] | string,
): RecordPolicyAction | null => KIND_TO_ACTION[kind] ?? null;

export type RecordScopeOperationInput = Pick<EdgeApiOperation, 'kind' | 'recordScopeTree'>;

const emptyCompileSession = (): SessionScopeSnapshot => ({
  userId: 0,
  roles: [],
  isAdmin: false,
  serverContext: {},
  userAttrs: {},
  scope: {},
  scopeHash: 'anon',
});

const compileScopeForOperation = (
  edgeModelId: string,
  operation: RecordScopeOperationInput,
  session: SessionScopeSnapshot,
) => {
  const filters = listEnabledRecordPoliciesForModel(edgeModelId);
  return compileOperationScopeTreeToWhere(operation.recordScopeTree, filters, session);
};

const isScopeSkippedForKind = (kind: string): boolean => kind === 'create';

const hasScopeTree = (operation: RecordScopeOperationInput): boolean => (
  Boolean(operation.recordScopeTree)
);

type ApplyRecordPoliciesInput = {
  model: EdgeModelDefinition;
  operation: RecordScopeOperationInput;
  session: SessionScopeSnapshot | null;
  /** Existing where (defaultWhere + user filters). */
  baseWhere?: WhereOptions;
};

type ApplyRecordPoliciesResult = {
  where: WhereOptions;
  bypassed: boolean;
  enforced: boolean;
  scopeHash: string | null;
  denyAll: boolean;
};

const passthrough = (
  baseWhere: WhereOptions | undefined,
  extras?: Partial<ApplyRecordPoliciesResult>,
): ApplyRecordPoliciesResult => ({
  where: baseWhere ?? {},
  bypassed: false,
  enforced: false,
  scopeHash: null,
  denyAll: false,
  ...extras,
});

/**
 * Merge compiled per-operation scope filters into WHERE (Data API + custom executors).
 */
export const applyRecordPolicies = (
  input: ApplyRecordPoliciesInput,
): ApplyRecordPoliciesResult => {
  const { operation } = input;

  if (isScopeSkippedForKind(operation.kind) || !hasScopeTree(operation)) {
    return passthrough(input.baseWhere);
  }

  const action = mapOperationKindToRecordPolicyAction(operation.kind);
  if (!action || action === 'create') {
    return passthrough(input.baseWhere);
  }

  const session = input.session;
  if (session && sessionBypassesRecordScope(session)) {
    return passthrough(input.baseWhere, {
      bypassed: true,
      scopeHash: session.scopeHash,
    });
  }

  const compileSession = session ?? emptyCompileSession();
  const compiled = compileScopeForOperation(input.model.id, operation, compileSession);
  return {
    where: mergeWhereAnd(input.baseWhere, compiled.where),
    bypassed: false,
    enforced: true,
    scopeHash: session?.scopeHash ?? 'anon',
    denyAll: compiled.denyAll,
  };
};

/** Convenience for server-function / VERTICAL executors that already have model + operation metadata. */
export const compileRecordScopeWhereForOperation = (
  model: EdgeModelDefinition,
  operation: RecordScopeOperationInput,
  session: SessionScopeSnapshot | null,
  baseWhere?: WhereOptions,
): ApplyRecordPoliciesResult => applyRecordPolicies({
  model,
  operation,
  session,
  baseWhere,
});

/** @deprecated Create never applies row scope. */
export const assertCreatePayloadInScope = (): void => {};

export const assertLoadedRecordInScope = (
  model: EdgeModelDefinition,
  record: Record<string, unknown> | null,
  session: SessionScopeSnapshot | null,
  action: RecordPolicyAction = 'read',
  operation: RecordScopeOperationInput = { kind: 'getOne' },
): void => {
  if (!record) {
    throw new Error('Record not found.');
  }
  if (isScopeSkippedForKind(operation.kind) || !hasScopeTree(operation)) {
    return;
  }
  if (sessionBypassesRecordScope(session)) {
    return;
  }
  if (!session) {
    logRecordPolicyDeny({
      reason: 'unauthenticated',
      edgeModelId: model.id,
      action,
    });
    throw new Error('Record not found.');
  }
  const compiled = compileScopeForOperation(model.id, operation, session);
  if (compiled.denyAll || !recordMatchesSimpleWhere(record, compiled.where)) {
    logRecordPolicyDeny({
      reason: compiled.denyAll ? 'deny_all' : 'out_of_scope',
      edgeModelId: model.id,
      action,
      userId: session.userId,
      scopeHash: session.scopeHash,
    });
    throw new Error('Record not found.');
  }
};

/** @deprecated Model-level recordScope is removed; scope is per operation tree only. */
export const isRecordScopeEnforced = (): boolean => false;