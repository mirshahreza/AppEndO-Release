import { Op } from 'sequelize';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';
import type { RecordPolicyDocument } from '../../../../shared/api/contracts/record-policy';
import type { SessionScopeSnapshot } from '../sessionScope.service';

const policyState = vi.hoisted(() => ({
  policies: [] as RecordPolicyDocument[],
}));

vi.mock('../recordPolicyStore', () => ({
  listEnabledRecordPoliciesForModel: vi.fn(() => policyState.policies.filter((policy) => policy.enabled)),
}));

vi.mock('../recordPolicyDenyLog', () => ({
  logRecordPolicyDeny: vi.fn(),
}));

import {
  applyRecordPolicies,
  assertLoadedRecordInScope,
} from '../applyRecordPolicies';

const model = {
  id: 'em_customer',
  objectName: 'Customer',
} as EdgeModelDefinition;

const session = (): SessionScopeSnapshot => ({
  userId: 7,
  email: 'a@example.com',
  roles: ['STAFF'],
  isAdmin: false,
  serverContext: {
    'user.id': 7,
    'scope.tenant': ['t-1'],
  },
  userAttrs: { id: 7 },
  scope: { tenant: { ids: ['t-1'], mode: 'subtree' } },
  scopeHash: 'stest',
});

const tenantFilter = (): RecordPolicyDocument => ({
  id: 'rp_active',
  edgeModelId: 'em_customer',
  name: 'Tenant scope',
  enabled: true,
  version: 1,
  predicate: { op: 'inScopeSet', field: 'tenantId', value: { ref: 'scope.tenant' } },
});

const operationTree = {
  kind: 'filter' as const,
  filterId: 'rp_active',
};

describe('applyRecordPolicies', () => {
  beforeEach(() => {
    policyState.policies = [tenantFilter()];
  });

  it('does not enforce without operation recordScopeTree', () => {
    const result = applyRecordPolicies({
      model,
      operation: { kind: 'list' },
      session: session(),
      baseWhere: { status: 'open' },
    });
    expect(result.enforced).toBe(false);
    expect(result.where).toEqual({ status: 'open' });
  });

  it('merges compiled filter when recordScopeTree is set', () => {
    const result = applyRecordPolicies({
      model,
      operation: { kind: 'list', recordScopeTree: operationTree },
      session: session(),
      baseWhere: { status: 'open' },
    });
    expect(result.enforced).toBe(true);
    expect(result.denyAll).toBe(false);
    const andParts = (result.where as { [key: symbol]: unknown })[Op.and];
    expect(andParts).toEqual(expect.arrayContaining([
      { status: 'open' },
      { tenantId: { [Op.in]: ['t-1'] } },
    ]));
  });

  it('skips scope on create', () => {
    const result = applyRecordPolicies({
      model,
      operation: { kind: 'create', recordScopeTree: operationTree },
      session: session(),
      baseWhere: {},
    });
    expect(result.enforced).toBe(false);
  });

  it('bypasses scope for admin', () => {
    const bypassed = applyRecordPolicies({
      model,
      operation: { kind: 'list', recordScopeTree: operationTree },
      session: { ...session(), isAdmin: true },
      baseWhere: { status: 'open' },
    });
    expect(bypassed.bypassed).toBe(true);
    expect(bypassed.where).toEqual({ status: 'open' });
  });

  it('bypasses scope for DEVELOPER role', () => {
    const bypassed = applyRecordPolicies({
      model,
      operation: { kind: 'list', recordScopeTree: operationTree },
      session: { ...session(), roles: ['DEVELOPER'] },
      baseWhere: { status: 'open' },
    });
    expect(bypassed.bypassed).toBe(true);
  });

  it('denies out-of-scope records on read', () => {
    const op = { kind: 'getOne' as const, recordScopeTree: operationTree };
    expect(() => assertLoadedRecordInScope(
      model,
      { tenantId: 't-2' },
      session(),
      'read',
      op,
    )).toThrow('Record not found.');

    expect(() => assertLoadedRecordInScope(
      model,
      { tenantId: 't-1' },
      session(),
      'read',
      op,
    )).not.toThrow();
  });
});