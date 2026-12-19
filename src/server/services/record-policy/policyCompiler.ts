import { Op, type WhereOptions } from 'sequelize';
import type {
  RecordPolicyDocument,
  RecordPolicyPredicateNode,
  RecordPolicyTreeNode,
  RecordPolicyValueRef,
} from '../../../shared/api/contracts/record-policy';
import { pruneScopeTreeToKnownFilters } from '../../../shared/api/contracts/record-policy';
import { DENY_ALL_WHERE, mergeWhereAnd, mergeWhereOr } from './whereMerge';
import type { SessionScopeSnapshot } from './sessionScope.service';

const resolveValueRef = (
  value: RecordPolicyValueRef,
  session: SessionScopeSnapshot,
): unknown => {
  if ('literal' in value) {
    return value.literal;
  }
  const ref = value.ref;
  if (Object.prototype.hasOwnProperty.call(session.serverContext, ref)) {
    return session.serverContext[ref] ?? null;
  }
  return null;
};

const compileNode = (
  node: RecordPolicyPredicateNode,
  session: SessionScopeSnapshot,
): WhereOptions => {
  // A malformed node (no args, field or value) denies: a record policy must never widen access.
  if (node.op === 'and' || node.op === 'or' || node.op === 'not') {
    const args = node.args;
    if (!args) {
      return DENY_ALL_WHERE;
    }
    if (node.op === 'not') {
      return args[0] ? { [Op.not]: compileNode(args[0], session) } : DENY_ALL_WHERE;
    }
    const children = args.map((child) => compileNode(child, session));
    return node.op === 'and' ? mergeWhereAnd(...children) : mergeWhereOr(...children);
  }

  const field = node.field;
  if (!field) {
    return DENY_ALL_WHERE;
  }
  if (node.op === 'isNull') {
    return { [field]: { [Op.is]: null } };
  }
  if (node.op === 'isNotNull') {
    return { [field]: { [Op.not]: null } };
  }

  const value = node.value;
  if (!value) {
    return DENY_ALL_WHERE;
  }
  switch (node.op) {
    case 'eq':
      return { [field]: { [Op.eq]: resolveValueRef(value, session) } };
    case 'neq':
      return { [field]: { [Op.ne]: resolveValueRef(value, session) } };
    case 'in':
    case 'inScopeSet':
    case 'inSubtree': {
      const raw = resolveValueRef(value, session);
      const list = Array.isArray(raw) ? raw : [raw];
      if (list.length === 0) {
        return DENY_ALL_WHERE;
      }
      return { [field]: { [Op.in]: list } };
    }
    case 'notIn': {
      const raw = resolveValueRef(value, session);
      const list = Array.isArray(raw) ? raw : [raw];
      return { [field]: { [Op.notIn]: list } };
    }
    case 'gt':
      return { [field]: { [Op.gt]: resolveValueRef(value, session) } };
    case 'gte':
      return { [field]: { [Op.gte]: resolveValueRef(value, session) } };
    case 'lt':
      return { [field]: { [Op.lt]: resolveValueRef(value, session) } };
    case 'lte':
      return { [field]: { [Op.lte]: resolveValueRef(value, session) } };
    case 'startswith': {
      const v = resolveValueRef(value, session);
      return { [field]: { [Op.like]: `${String(v ?? '')}%` } };
    }
    case 'contains': {
      const v = resolveValueRef(value, session);
      return { [field]: { [Op.like]: `%${String(v ?? '')}%` } };
    }
    default:
      return DENY_ALL_WHERE;
  }
};

export const selectApplicablePolicies = (
  policies: readonly RecordPolicyDocument[],
): RecordPolicyDocument[] => (
  policies.filter((policy) => policy.enabled)
);

type CompilePoliciesResult = {
  where: WhereOptions;
  applicable: RecordPolicyDocument[];
  denyAll: boolean;
};

type TreeCompileResult = {
  where: WhereOptions;
  denyAll: boolean;
  applicableIds: string[];
};

const compileTreeNode = (
  node: RecordPolicyTreeNode,
  byId: Map<string, RecordPolicyDocument>,
  session: SessionScopeSnapshot,
): TreeCompileResult => {
  if (node.kind === 'filter') {
    const policy = byId.get(node.filterId);
    if (!policy || !policy.enabled) {
      return { where: DENY_ALL_WHERE, denyAll: true, applicableIds: [] };
    }
    return {
      where: compileNode(policy.predicate, session),
      denyAll: false,
      applicableIds: [policy.id],
    };
  }

  const parts = node.children.map((child) => compileTreeNode(child, byId, session));
  if (node.op === 'and') {
    if (parts.length === 0) {
      return { where: {}, denyAll: false, applicableIds: [] };
    }
    if (parts.some((part) => part.denyAll)) {
      return {
        where: DENY_ALL_WHERE,
        denyAll: true,
        applicableIds: parts.flatMap((part) => part.applicableIds),
      };
    }
    return {
      where: mergeWhereAnd(...parts.map((part) => part.where)),
      denyAll: false,
      applicableIds: parts.flatMap((part) => part.applicableIds),
    };
  }

  const alive = parts.filter((part) => !part.denyAll);
  if (alive.length === 0) {
    return { where: DENY_ALL_WHERE, denyAll: true, applicableIds: [] };
  }
  return {
    where: mergeWhereOr(...alive.map((part) => part.where)),
    denyAll: false,
    applicableIds: alive.flatMap((part) => part.applicableIds),
  };
};

/**
 * Compile the model's policy tree into a WHERE.
 * Scope is the same for every Data API kind. Empty tree with no policies ⇒ no filter
 * (caller treats On+empty like Off). Tree leaves that do not match the principal are false.
 */
export const compileSinglePolicyToWhere = (
  policy: RecordPolicyDocument | undefined,
  session: SessionScopeSnapshot,
): CompilePoliciesResult => {
  if (!policy || !policy.enabled) {
    return { where: policy ? DENY_ALL_WHERE : {}, applicable: [], denyAll: Boolean(policy) };
  }
  return {
    where: compileNode(policy.predicate, session),
    applicable: [policy],
    denyAll: false,
  };
};

/**
 * Compile a per-operation scope tree (named filters from the model library).
 * Empty / missing tree ⇒ no filter. Unknown filter ids are pruned; empty group ⇒ no constraint.
 */
export const compileOperationScopeTreeToWhere = (
  tree: RecordPolicyTreeNode | undefined,
  filters: readonly RecordPolicyDocument[],
  session: SessionScopeSnapshot,
): CompilePoliciesResult => {
  const enabled = selectApplicablePolicies(filters);
  const byId = new Map(enabled.map((policy) => [policy.id, policy]));
  const known = new Set(byId.keys());
  const pruned = pruneScopeTreeToKnownFilters(tree, known);
  if (!pruned) {
    return { where: {}, applicable: [], denyAll: false };
  }
  const compiled = compileTreeNode(pruned, byId, session);
  const applicable = compiled.applicableIds
    .map((id) => byId.get(id))
    .filter((policy): policy is RecordPolicyDocument => Boolean(policy));
  return {
    where: compiled.where,
    applicable,
    denyAll: compiled.denyAll,
  };
};

/** @deprecated Use compileOperationScopeTreeToWhere */
export const compilePoliciesToWhere = (
  policies: readonly RecordPolicyDocument[],
  session: SessionScopeSnapshot,
  tree?: RecordPolicyTreeNode,
): CompilePoliciesResult => compileOperationScopeTreeToWhere(tree, policies, session);

/** Evaluate whether a plain record satisfies compiled where for create checks / assert. */
export const recordMatchesSimpleWhere = (
  record: Record<string, unknown>,
  where: WhereOptions,
): boolean => {
  // Lightweight structural check for common Op shapes produced by this compiler.
  // Full Sequelize semantics are enforced at query time; this guards create/assert paths.
  const visit = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') {
      return true;
    }
    const obj = node as Record<string | symbol, unknown>;
    if (Op.and in obj) {
      const parts = obj[Op.and];
      return Array.isArray(parts) && parts.every(visit);
    }
    if (Op.or in obj) {
      const parts = obj[Op.or];
      return Array.isArray(parts) && parts.some(visit);
    }
    if (Op.not in obj) {
      return !visit(obj[Op.not]);
    }
    for (const [field, condition] of Object.entries(obj)) {
      if (typeof field !== 'string') {
        continue;
      }
      const value = record[field];
      if (!condition || typeof condition !== 'object') {
        if (value !== condition) {
          return false;
        }
        continue;
      }
      const cond = condition as Record<string | symbol, unknown>;
      if (Op.eq in cond && value !== cond[Op.eq]) {
        return false;
      }
      if (Op.ne in cond && value === cond[Op.ne]) {
        return false;
      }
      if (Op.in in cond) {
        const list = cond[Op.in];
        if (!Array.isArray(list) || !list.includes(value as never)) {
          return false;
        }
      }
      if (Op.notIn in cond) {
        const list = cond[Op.notIn];
        if (Array.isArray(list) && list.includes(value as never)) {
          return false;
        }
      }
      if (Op.is in cond && cond[Op.is] === null && value != null) {
        return false;
      }
    }
    return true;
  };
  return visit(where);
};
