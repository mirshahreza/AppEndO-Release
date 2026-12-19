import type { RecordPolicyTreeNode } from '../../../shared/api/contracts/record-policy';
import type { SessionScopeSnapshot } from './sessionScope.service';
import { listEnabledRecordPoliciesForModel } from './recordPolicyStore';
import { compileOperationScopeTreeToWhere, selectApplicablePolicies } from './policyCompiler';
import type { RecordPolicyAction } from '../../../shared/api/contracts/record-policy';
import { mapOperationKindToRecordPolicyAction } from './applyRecordPolicies';
import { sessionBypassesRecordScope } from './recordScopeBypass';

type ExplainAccessInput = {
  edgeModelId: string;
  action: RecordPolicyAction;
  session: SessionScopeSnapshot;
  recordScopeTree?: RecordPolicyTreeNode;
};

type ExplainAccessResult = {
  edgeModelId: string;
  action: RecordPolicyAction;
  adminBypassed: boolean;
  scopeConfigured: boolean;
  applicableFilterIds: string[];
  denyAll: boolean;
  scopeHash: string;
  memberships: Record<string, { ids: string[]; mode: string }>;
  compiledWhereSummary: string;
};

const summarizeWhere = (where: unknown): string => {
  try {
    return JSON.stringify(where, (_key, value) => {
      if (typeof value === 'symbol') {
        return value.toString();
      }
      return value;
    });
  } catch {
    return '[unserializable where]';
  }
};

export const explainRecordAccess = (input: ExplainAccessInput): ExplainAccessResult => {
  const filters = listEnabledRecordPoliciesForModel(input.edgeModelId);
  const adminBypassed = sessionBypassesRecordScope(input.session);
  const scopeConfigured = Boolean(input.recordScopeTree);

  if (adminBypassed || !scopeConfigured || input.action === 'create') {
    return {
      edgeModelId: input.edgeModelId,
      action: input.action,
      adminBypassed,
      scopeConfigured,
      applicableFilterIds: [],
      denyAll: false,
      scopeHash: input.session.scopeHash,
      memberships: input.session.scope,
      compiledWhereSummary: '{}',
    };
  }

  const applicable = selectApplicablePolicies(filters);
  const compiled = compileOperationScopeTreeToWhere(
    input.recordScopeTree,
    filters,
    input.session,
  );

  return {
    edgeModelId: input.edgeModelId,
    action: input.action,
    adminBypassed: false,
    scopeConfigured: true,
    applicableFilterIds: applicable.map((policy) => policy.id),
    denyAll: compiled.denyAll,
    scopeHash: input.session.scopeHash,
    memberships: input.session.scope,
    compiledWhereSummary: summarizeWhere(compiled.where),
  };
};

const explainRecordAccessForOperationKind = (
  edgeModelId: string,
  operationKind: string,
  session: SessionScopeSnapshot,
  recordScopeTree?: RecordPolicyTreeNode,
): ExplainAccessResult | null => {
  const action = mapOperationKindToRecordPolicyAction(operationKind);
  if (!action) {
    return null;
  }
  return explainRecordAccess({
    edgeModelId,
    action,
    session,
    recordScopeTree,
  });
};

export { explainRecordAccessForOperationKind };