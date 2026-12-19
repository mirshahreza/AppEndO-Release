import { Op } from 'sequelize';
import { describe, expect, it } from 'vitest';
import { compilePoliciesToWhere, compileSinglePolicyToWhere } from '../policyCompiler';
import { DENY_ALL_WHERE, mergeWhereAnd } from '../whereMerge';
import type { SessionScopeSnapshot } from '../sessionScope.service';
import type { RecordPolicyDocument } from '../../../../shared/api/contracts/record-policy';

const session = (overrides?: Partial<SessionScopeSnapshot>): SessionScopeSnapshot => ({
  userId: 7,
  email: 'a@example.com',
  roles: ['STAFF'],
  isAdmin: false,
  serverContext: {
    'user.id': 7,
    'user.gender': 'F',
    'sys.roles': ['STAFF'],
    'scope.org': ['120.001', '120.001.001'],
    'scope.geo': [],
  },
  userAttrs: { id: 7, gender: 'F' },
  scope: {
    org: { ids: ['120.001', '120.001.001'], mode: 'subtree' },
    geo: { ids: [], mode: 'subtree' },
  },
  scopeHash: 'stest',
  ...overrides,
});

const policy = (partial: Partial<RecordPolicyDocument> & Pick<RecordPolicyDocument, 'id' | 'predicate'>): RecordPolicyDocument => ({
  edgeModelId: 'em_customer',
  name: partial.name ?? partial.id,
  enabled: true,
  version: 1,
  ...partial,
});

describe('policyCompiler', () => {
  it('compiles org + geo and, deny-wins, and fail-closed', () => {
    const allow = policy({
      id: 'rp_allow',
      predicate: {
        op: 'and',
        args: [
          { op: 'inSubtree', field: 'orgUnitId', value: { ref: 'scope.org' } },
          { op: 'inSubtree', field: 'regionId', value: { ref: 'scope.geo' } },
        ],
      },
    });
    const compiled = compilePoliciesToWhere([allow], session(), {
      kind: 'filter',
      filterId: 'rp_allow',
    });
    expect(compiled.denyAll).toBe(false);
    const andParts = (compiled.where as { [key: symbol]: unknown })[Op.and];
    expect(Array.isArray(andParts)).toBe(true);
    expect(andParts).toHaveLength(2);

    const empty = compilePoliciesToWhere([], session());
    expect(empty.denyAll).toBe(false);
    expect(empty.where).toEqual({});
  });

  it('compiles gender attribute and owner refs from serverContext', () => {
    const gender = policy({
      id: 'rp_gender',
      predicate: { op: 'eq', field: 'gender', value: { ref: 'user.gender' } },
    });
    const compiled = compilePoliciesToWhere([gender], session(), {
      kind: 'filter',
      filterId: 'rp_gender',
    });
    expect(compiled.where).toMatchObject({ gender: { [Op.eq]: 'F' } });

    const owner = policy({
      id: 'rp_owner',
      predicate: { op: 'eq', field: 'ownerUserId', value: { ref: 'user.id' } },
    });
    expect(compilePoliciesToWhere([owner], session(), {
      kind: 'filter',
      filterId: 'rp_owner',
    }).where).toMatchObject({
      ownerUserId: { [Op.eq]: 7 },
    });
  });

  it('mergeWhereAnd combines fragments', () => {
    const merged = mergeWhereAnd({ a: 1 }, { b: 2 });
    expect(merged).toEqual({ [Op.and]: [{ a: 1 }, { b: 2 }] });
  });

  it('compiles an OR policy tree as a union of predicates', () => {
    const orgScope = policy({
      id: 'rp_org',
      predicate: { op: 'inSubtree', field: 'orgUnitId', value: { ref: 'scope.org' } },
    });
    const owner = policy({
      id: 'rp_owner',
      predicate: { op: 'eq', field: 'ownerUserId', value: { ref: 'user.id' } },
    });
    const compiled = compilePoliciesToWhere([orgScope, owner], session(), {
      kind: 'group',
      op: 'or',
      children: [
        { kind: 'filter', filterId: 'rp_org' },
        { kind: 'filter', filterId: 'rp_owner' },
      ],
    });
    expect(compiled.denyAll).toBe(false);
    const orParts = (compiled.where as { [key: symbol]: unknown })[Op.or];
    expect(Array.isArray(orParts)).toBe(true);
    expect(orParts).toHaveLength(2);
  });

  it('prunes disabled filter leaves from the operation tree', () => {
    const active = policy({
      id: 'rp_active',
      predicate: { op: 'eq', field: 'ownerUserId', value: { ref: 'user.id' } },
    });
    const draft = policy({
      id: 'rp_draft',
      enabled: false,
      predicate: { op: 'eq', field: 'ownerUserId', value: { literal: '0' } },
    });
    const compiled = compilePoliciesToWhere([active, draft], session(), {
      kind: 'group',
      op: 'and',
      children: [
        { kind: 'filter', filterId: 'rp_draft' },
        { kind: 'filter', filterId: 'rp_active' },
      ],
    });
    expect(compiled.denyAll).toBe(false);
    expect(compiled.where).toMatchObject({ ownerUserId: { [Op.eq]: 7 } });
  });
});

describe('policyCompiler — malformed nodes deny', () => {
  const whereFor = (predicate: unknown) =>
    compileSinglePolicyToWhere(policy({ id: 'rp_bad', predicate: predicate as never }), session()).where;

  it('denies a node without its field, value or args instead of widening access', () => {
    expect(whereFor({ op: 'eq', value: { literal: 1 } })).toEqual(DENY_ALL_WHERE);
    expect(whereFor({ op: 'eq', field: 'ownerId' })).toEqual(DENY_ALL_WHERE);
    expect(whereFor({ op: 'and' })).toEqual(DENY_ALL_WHERE);
    expect(whereFor({ op: 'not', args: [] })).toEqual(DENY_ALL_WHERE);
  });

  it('keeps an explicitly empty and as no filter, as before', () => {
    expect(whereFor({ op: 'and', args: [] })).toEqual({});
  });
});
