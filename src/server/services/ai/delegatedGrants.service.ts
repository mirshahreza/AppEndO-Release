import { randomUUID } from 'node:crypto';
import { Op, type Sequelize } from 'sequelize';
import { currentRunAttribution } from '../../../core/ai/agent/runAttribution';
import {
  DELEGATED_GRANT_DEFAULT_DAYS,
  DELEGATED_GRANT_MAX_DAYS,
  DELEGATED_GRANT_MAX_OPERATIONS,
  DELEGATED_GRANT_MAX_UNASKED_WRITES,
  DELEGATED_GRANT_REMIND_DAYS,
  type AdminGrant,
  type DelegatedGrant,
  type DelegatedGrantOperation,
  type DelegatedGrantRefusal,
  type DelegatedGrantRisk,
  type DelegatedGrantSubjectKind,
  type GrantOperationView,
  type GrantPreApproval,
  type MyGrant,
} from '../../../shared/api/contracts/ai/delegatedGrant';
import { PRODUCT_AUDIENCE_CORE_OPERATION_AREAS } from '../../../shared/api/contracts/ai/assistantAudience';
import { BUILT_IN_CATALOG_ID, compareRisk, type OperationRisk } from '../../../shared/api/contracts/api-catalog/types';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { toDbBigint } from '../../db/controlPlaneDbValues';
import { getDelegatedGrantModel, type DelegatedGrantAttributes } from '../../domain/ai/delegatedGrantSequelizeModels';
import { emitRecordEvent } from '../../domain/record-events/emitRecordEvent';
import { loadUsernameMap } from '../../domain/users/userQueryHelpers';
import { findAuthUserRecordById } from '../../domain/users/userRepository';
import { HttpError } from '../../errors/HttpError';
import { operationContract, operationContractHash } from '../api-catalog/operationContract';
import { hasBreakingChange } from './workDependencies';
import type { DispatchIdentity } from '../api-catalog/inProcessDispatch';
import { effectiveRisk, operationRegistry, type OperationDefinition, type OperationOverride } from '../api-catalog/operationRegistry';
import { signDelegatedAccessToken } from '../auth/token.service';
import { apiCatalogRepository } from '../../domain/api-catalog/apiCatalogRepository';
import { operationTitleTexts } from '../api-catalog/operationText';
import { listWaitingAgentRuns, readAgentRun, stopAgentRun } from './agentRuns';
import { preApprovalProblem } from './grantPreApproval';

/**
 * #243 — delegated grants: a background run acts as its user only through a grant the user made,
 * for one piece of work, a fixed list of operations and a limited time. The grant and the user are
 * read again before every operation, so a revoke, a lock or a lost role holds from the next one on.
 * Design: docs/architecture/delegated-grant.md.
 */

export const DELEGATED_GRANT_SUBJECT = 'base_ai_delegated_grants';
const DAY_MS = 86_400_000;

let testSequelize: Sequelize | null = null;

export const configureDelegatedGrantsSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

const db = (): Sequelize => testSequelize ?? getControlPlaneSequelize();
const model = () => getDelegatedGrantModel(db());

const iso = (value: Date | string | null): string | null => (value ? new Date(value).toISOString() : null);

const toGrant = (row: DelegatedGrantAttributes): DelegatedGrant => ({
  id: row.grantKey,
  ownerUserId: Number(row.ownerUserId),
  subjectKind: row.subjectKind as DelegatedGrantSubjectKind,
  subjectId: row.subjectId,
  title: row.title,
  agentKey: row.agentKey,
  skillId: row.skillId,
  skillVersion: row.skillVersion,
  operations: JSON.parse(row.operations) as DelegatedGrantOperation[],
  maxRisk: row.maxRisk === 'write' ? 'write' : 'read',
  createdVia: row.createdVia === 'chat' ? 'chat' : 'ui',
  status: row.revokedAt ? 'revoked' : new Date(row.expiresAt).getTime() <= Date.now() ? 'expired' : 'active',
  expiresAt: iso(row.expiresAt)!,
  lastUsedAt: iso(row.lastUsedAt),
  revokedAt: iso(row.revokedAt),
  createdAt: iso(row.createdAt)!,
});

/** The user's own say over what works without them: only they change it. */
const CONSENT_AREAS: readonly string[] = ['myGrants', 'mySchedules', 'myMcpClients'];
const grantableCoreAreas = new Set(PRODUCT_AUDIENCE_CORE_OPERATION_AREAS.filter((area) => !CONSENT_AREAS.includes(area)));

/**
 * What may be delegated at all, as a list of what is allowed: operations of installed packages and
 * runtime APIs, and the user's own areas of the core. Everything else in the core (users, roles,
 * settings, packages, the catalog) stays closed, and so does every `sensitive` operation. The
 * user's grants are in their own areas for the chat, but no grant covers grants or schedules.
 */
export const isGrantableOperation = (operation: Pick<OperationDefinition, 'id' | 'catalogId'>, risk: OperationRisk): boolean => (
  risk !== 'sensitive'
  && (operation.catalogId !== BUILT_IN_CATALOG_ID || grantableCoreAreas.has(operation.id.split('.')[1] ?? ''))
);

const expiryFromDays = (days: number | undefined): Date => {
  const value = days ?? DELEGATED_GRANT_DEFAULT_DAYS;
  if (!Number.isInteger(value) || value < 1 || value > DELEGATED_GRANT_MAX_DAYS) {
    throw new HttpError(400, `days must be a whole number from 1 to ${DELEGATED_GRANT_MAX_DAYS}.`);
  }
  return new Date(Date.now() + value * DAY_MS);
};

export type CreateDelegatedGrantInput = {
  /** The signed-in user who confirmed the grant; never taken from what the model sent. */
  ownerUserId: number;
  subjectKind: DelegatedGrantSubjectKind;
  subjectId: string;
  title: string;
  agentKey?: string | null;
  skillId?: string | null;
  skillVersion?: number | null;
  operations: Array<{ operationId: string; preApproval?: GrantPreApproval }>;
  maxRisk: DelegatedGrantRisk;
  days?: number;
  createdVia: 'chat' | 'ui';
};

/** Saves a grant the user confirmed. An operation that may not be delegated refuses the whole grant. */
export const createDelegatedGrant = async (
  input: CreateDelegatedGrantInput,
  overrides: Map<string, OperationOverride>,
): Promise<DelegatedGrant> => {
  const ids = [...new Set(input.operations.map((item) => item.operationId))];
  if (ids.length === 0 || ids.length > DELEGATED_GRANT_MAX_OPERATIONS) {
    throw new HttpError(400, `A grant holds 1 to ${DELEGATED_GRANT_MAX_OPERATIONS} operations.`);
  }
  const title = input.title.trim().slice(0, 200);
  if (!title) throw new HttpError(400, 'title is required.');
  const operations = ids.map((operationId): DelegatedGrantOperation => {
    const operation = operationRegistry.get(operationId);
    if (!operation) throw new HttpError(400, `Operation "${operationId}" does not exist.`);
    const risk = effectiveRisk(operation, overrides.get(operationId));
    if (!isGrantableOperation(operation, risk)) throw new HttpError(400, `Operation "${operationId}" cannot run without the user.`);
    if (compareRisk(risk, input.maxRisk) > 0) throw new HttpError(400, `Operation "${operationId}" is above the risk of this grant.`);
    const saved = { operationId, contract: operationContract(operation), contractHash: operationContractHash(operation) };
    const preApproval = input.operations.find((item) => item.operationId === operationId)?.preApproval;
    if (!preApproval) return { ...saved, mode: 'ask' };
    const problem = preApprovalProblem(operation, risk, preApproval);
    if (problem) throw new HttpError(400, `Operation "${operationId}" cannot be allowed ahead of time: ${problem}.`);
    return { ...saved, mode: 'pre_approved', preApproval };
  });
  const expiresAt = expiryFromDays(input.days);
  const grantKey = randomUUID();
  return db().transaction(async (transaction) => {
    const row = await model().create({
      grantKey,
      ownerUserId: toDbBigint(input.ownerUserId) as unknown as string,
      subjectKind: input.subjectKind,
      subjectId: input.subjectId,
      title,
      agentKey: input.agentKey ?? null,
      skillId: input.skillId ?? null,
      skillVersion: input.skillVersion ?? null,
      operations: JSON.stringify(operations),
      maxRisk: input.maxRisk,
      createdVia: input.createdVia,
      expiresAt,
    }, { transaction });
    await emitRecordEvent({
      subjectKind: DELEGATED_GRANT_SUBJECT,
      subjectId: grantKey,
      eventKind: 'created',
      source: 'patch',
      actorKind: 'user',
      actorUserId: input.ownerUserId,
      payload: {
        subjectKind: input.subjectKind, subjectId: input.subjectId, operationIds: ids, preApprovedIds: operations.filter((item) => item.mode === 'pre_approved').map((item) => item.operationId), maxRisk: input.maxRisk, expiresAt: expiresAt.toISOString(),
      },
      transaction,
    });
    return toGrant(row.get({ plain: true }) as DelegatedGrantAttributes);
  });
};

const findRow = (grantId: string) => model().findOne({ where: { grantKey: grantId } });

/** The grant when `ownerUserId` made it; another user's grant is null, as a missing one is. */
export const readOwnDelegatedGrant = async (grantId: string, ownerUserId: number): Promise<DelegatedGrant | null> => {
  const row = await findRow(grantId);
  return row && Number(row.ownerUserId) === ownerUserId ? toGrant(row.get({ plain: true }) as DelegatedGrantAttributes) : null;
};

export const listOwnDelegatedGrants = async (ownerUserId: number): Promise<DelegatedGrant[]> => {
  const rows = await model().findAll({ where: { ownerUserId: String(ownerUserId) }, order: [['createdAt', 'DESC'], ['id', 'DESC']] });
  return rows.map((row) => toGrant(row.get({ plain: true }) as DelegatedGrantAttributes));
};

/** The user's grant for this work that still counts; the one that lasts longest. */
export const findActiveOwnGrantFor = async (ownerUserId: number, subjectKind: DelegatedGrantSubjectKind, subjectId: string): Promise<DelegatedGrant | null> => {
  const row = await model().findOne({
    where: { ownerUserId: String(ownerUserId), subjectKind, subjectId, revokedAt: null, expiresAt: { [Op.gt]: new Date() } }, order: [['expiresAt', 'DESC']],
  });
  return row ? toGrant(row.get({ plain: true }) as DelegatedGrantAttributes) : null;
};

/** Whether this work already has a grant, whoever made it. */
export const hasDelegatedGrantFor = async (subjectKind: DelegatedGrantSubjectKind, subjectId: string): Promise<boolean> => (
  await model().count({ where: { subjectKind, subjectId } }) > 0
);

/** An operation as the card and the list show it. One that is gone keeps its id. */
export const grantOperationView = (
  item: { operationId: string; preApproval?: GrantPreApproval },
  risk: DelegatedGrantRisk,
): GrantOperationView => {
  const operation = operationRegistry.get(item.operationId);
  const titleTexts = operation && operationTitleTexts(operation);
  return {
    operationId: item.operationId,
    risk,
    ...(operation ? { titleKey: operation.titleKey } : {}),
    ...(titleTexts ? { titleTexts } : {}),
    ...(item.preApproval ? { preApproval: item.preApproval } : {}),
  };
};

const changedOperations = (operations: readonly DelegatedGrantOperation[]): string[] => operations.filter((item) => {
  const operation = operationRegistry.get(item.operationId);
  return operation && hasBreakingChange(item, operation);
}).map((item) => item.operationId);

/** The grant for its owner, without the saved contracts. */
export const toMyGrant = ({ ownerUserId: _owner, operations, ...grant }: DelegatedGrant, overrides: Map<string, OperationOverride>): MyGrant => ({
  ...grant,
  ...(changedOperations(operations).length > 0 ? { hasChanged: true } : {}),
  operations: operations.map((item) => {
    const operation = operationRegistry.get(item.operationId);
    return grantOperationView(item, operation && effectiveRisk(operation, overrides.get(item.operationId)) === 'read' ? 'read' : 'write');
  }),
});

/** Every user's grants for an admin: whose, state and counts; never the title or a value. */
export const listDelegatedGrantsForAdmin = async (page: number, pageSize: number): Promise<{ items: AdminGrant[]; totalCount: number }> => {
  const { rows, count } = await model().findAndCountAll({ order: [['createdAt', 'DESC'], ['id', 'DESC']], offset: (page - 1) * pageSize, limit: pageSize });
  const usernames = await loadUsernameMap(rows.map((row) => Number(row.ownerUserId)));
  return {
    totalCount: count,
    items: rows.map((row) => {
      const grant = toGrant(row.get({ plain: true }) as DelegatedGrantAttributes);
      return {
        id: grant.id,
        ownerUserId: grant.ownerUserId,
        ownerLabel: usernames.get(grant.ownerUserId) ?? null,
        subjectKind: grant.subjectKind,
        maxRisk: grant.maxRisk,
        status: grant.status,
        expiresAt: grant.expiresAt,
        lastUsedAt: grant.lastUsedAt,
        revokedAt: grant.revokedAt,
        createdAt: grant.createdAt,
        operationCount: grant.operations.length,
      };
    }),
  };
};

/**
 * Grants that end soon and whose owner was not told yet; each is returned once. A background task
 * runs once, so its grant is not renewed.
 */
export const takeGrantsToRemind = async (now: Date = new Date()): Promise<DelegatedGrant[]> => {
  const rows = await model().findAll({
    where: {
      revokedAt: null,
      renewalRemindedAt: null,
      subjectKind: { [Op.ne]: 'agent_task' },
      expiresAt: { [Op.gt]: now, [Op.lte]: new Date(now.getTime() + DELEGATED_GRANT_REMIND_DAYS * DAY_MS) },
    },
    limit: 200,
  });
  const taken: DelegatedGrant[] = [];
  for (const row of rows) {
    // eslint-disable-next-line no-await-in-loop
    const [changed] = await model().update({ renewalRemindedAt: now }, { where: { grantKey: row.grantKey, renewalRemindedAt: null } });
    if (changed === 1) taken.push(toGrant(row.get({ plain: true }) as DelegatedGrantAttributes));
  }
  return taken;
};

/** The operation as it is now, for a user who allows it again; what the grant allows does not grow. */
const allowAsItIsNow = (item: DelegatedGrantOperation, grant: DelegatedGrant, overrides: Map<string, OperationOverride>): DelegatedGrantOperation => {
  const operation = operationRegistry.get(item.operationId)!;
  const risk = effectiveRisk(operation, overrides.get(item.operationId));
  if (!isGrantableOperation(operation, risk) || compareRisk(risk, grant.maxRisk) > 0
    || (item.preApproval && preApprovalProblem(operation, risk, item.preApproval))) {
    throw new HttpError(409, `"${item.operationId}" has changed too much for this permission. Ask the assistant to propose the work again.`);
  }
  return { ...item, contract: operationContract(operation), contractHash: operationContractHash(operation) };
};

/**
 * Continues the same grant from today, with what it already allows and nothing more. An operation
 * that changed since is allowed as it is now, but only when a person renews (`byPerson`).
 */
export const renewOwnDelegatedGrant = async (
  grantId: string,
  ownerUserId: number,
  days?: number,
  options: { byPerson: boolean } = { byPerson: true },
): Promise<DelegatedGrant> => {
  const expiresAt = expiryFromDays(days);
  const current = await readOwnDelegatedGrant(grantId, ownerUserId);
  const changed = current ? changedOperations(current.operations) : [];
  if (changed.length > 0 && !options.byPerson) throw new HttpError(403, 'Something in this permission has changed: only the user can renew it, in "Left to the assistant".');
  const overrides = changed.length > 0 ? await apiCatalogRepository.listOverrides() : new Map<string, OperationOverride>();
  const operations = current && changed.length > 0
    ? current.operations.map((item) => (changed.includes(item.operationId) ? allowAsItIsNow(item, current, overrides) : item))
    : null;
  await db().transaction(async (transaction) => {
    const row = await model().findOne({ where: { grantKey: grantId, ownerUserId: String(ownerUserId) }, transaction });
    if (!row) throw new HttpError(404, 'Grant not found.');
    if (row.revokedAt) throw new HttpError(409, 'A revoked grant cannot be renewed.');
    const before = iso(row.expiresAt);
    await row.update({
      expiresAt, renewalRemindedAt: null, updatedAt: new Date(), ...(operations ? { operations: JSON.stringify(operations) } : {}),
    }, { transaction });
    await emitRecordEvent({
      subjectKind: DELEGATED_GRANT_SUBJECT,
      subjectId: grantId,
      eventKind: 'field.changed',
      source: 'patch',
      field: 'expiresAt',
      fromValue: { value: before },
      toValue: { value: expiresAt.toISOString() },
      actorKind: 'user',
      actorUserId: ownerUserId,
      ...(changed.length > 0 ? { payload: { allowedAsChanged: changed } } : {}),
      transaction,
    });
  });
  return (await readOwnDelegatedGrant(grantId, ownerUserId))!;
};

/** The id of the grant a waiting run works under. */
const grantIdOfWaitingRun = (resumeState: string): string | undefined => {
  try {
    return (JSON.parse(resumeState) as { agentTask?: { grantId?: string } }).agentTask?.grantId;
  } catch {
    return undefined;
  }
};

/** Ends the grant at once, and stops its runs that wait for an approval. False: no such grant. */
const revoke = async (grantId: string, where: { ownerUserId?: string }, actorUserId: number): Promise<boolean> => {
  const row = await model().findOne({ where: { grantKey: grantId, ...where } });
  if (!row) return false;
  await db().transaction(async (transaction) => {
    const [changed] = await model().update(
      { revokedAt: new Date(), revokedByUserId: toDbBigint(actorUserId) as unknown as string, updatedAt: new Date() },
      { where: { grantKey: grantId, revokedAt: null }, transaction },
    );
    if (changed !== 1) return;
    await emitRecordEvent({
      subjectKind: DELEGATED_GRANT_SUBJECT,
      subjectId: grantId,
      eventKind: 'status.changed',
      source: 'patch',
      field: 'status',
      fromValue: { value: 'active' },
      toValue: { value: 'revoked' },
      actorKind: 'user',
      actorUserId,
      transaction,
    });
  });
  const ownerUserId = Number(row.ownerUserId);
  for (const run of await listWaitingAgentRuns(ownerUserId)) {
    // eslint-disable-next-line no-await-in-loop
    if (grantIdOfWaitingRun(run.resumeState) === grantId) await stopAgentRun(run.runId, ownerUserId);
  }
  return true;
};

export const revokeOwnDelegatedGrant = async (grantId: string, ownerUserId: number): Promise<DelegatedGrant> => {
  if (!(await revoke(grantId, { ownerUserId: String(ownerUserId) }, ownerUserId))) throw new HttpError(404, 'Grant not found.');
  return (await readOwnDelegatedGrant(grantId, ownerUserId))!;
};

/** An admin ends any user's grant. The route behind it never returns what the grant holds. */
export const revokeDelegatedGrantAsAdmin = async (grantId: string, adminUserId: number): Promise<void> => {
  if (!(await revoke(grantId, {}, adminUserId))) throw new HttpError(404, 'Grant not found.');
};

export const DELEGATED_GRANT_REFUSAL_MESSAGES: Record<DelegatedGrantRefusal, string> = {
  not_found: 'The user\'s permission for this work no longer exists.',
  revoked: 'The user took back their permission for this work.',
  expired: 'The user\'s permission for this work has expired.',
  other_owner: 'The permission for this work belongs to another user.',
  other_subject: 'The permission was given for other work.',
  user_inactive: 'The user\'s account is not active.',
  password_change_required: 'The user must change their password first.',
  not_in_grant: 'The user did not allow this operation for this work.',
  risk_above_grant: 'This operation has a higher risk than the user allowed for this work.',
  not_grantable: 'This operation runs only when the user is there.',
  breaking_change: 'This operation has changed since the user allowed it. They must allow it again.',
};

export class DelegatedGrantRefusedError extends Error {
  constructor(readonly reason: DelegatedGrantRefusal) {
    super(DELEGATED_GRANT_REFUSAL_MESSAGES[reason]);
  }
}

/** A grant read just now, with the user as they are now. Good for one operation. */
export type OpenDelegatedGrant = {
  grant: DelegatedGrant;
  principal: FunctionDocAccessPrincipal;
  identity: () => DispatchIdentity;
};

/** Reads the grant and its user from the database; throws when the run may not act for them. */
export const openDelegatedGrant = async (
  grantId: string,
  expected: { ownerUserId: number | undefined; subjectKind?: DelegatedGrantSubjectKind; subjectId?: string },
): Promise<OpenDelegatedGrant> => {
  const row = await findRow(grantId);
  if (!row) throw new DelegatedGrantRefusedError('not_found');
  const grant = toGrant(row.get({ plain: true }) as DelegatedGrantAttributes);
  if (grant.ownerUserId !== expected.ownerUserId) throw new DelegatedGrantRefusedError('other_owner');
  if ((expected.subjectKind && grant.subjectKind !== expected.subjectKind)
    || (expected.subjectId && grant.subjectId !== expected.subjectId)) throw new DelegatedGrantRefusedError('other_subject');
  if (grant.status !== 'active') throw new DelegatedGrantRefusedError(grant.status);
  const user = await findAuthUserRecordById(grant.ownerUserId);
  if (!user || user.locked) throw new DelegatedGrantRefusedError('user_inactive');
  if (user.must_change_password) throw new DelegatedGrantRefusedError('password_change_required');
  const roles = user.roles.map((role) => role.toUpperCase());
  return {
    grant,
    principal: { isAdmin: roles.includes('ADMIN'), userId: user.id, email: user.email, roles },
    identity: () => ({
      accessToken: signDelegatedAccessToken({ id: user.id, email: user.email, role: user.role, roles: user.roles }, grant.id),
      clientIp: null,
      userId: String(user.id),
    }),
  };
};

/** The grant of the run this call belongs to; null for a run without one (a chat, today's tasks). */
export const openCurrentRunGrant = async (actorUserId: number | undefined): Promise<OpenDelegatedGrant | null> => {
  const grantId = currentRunAttribution()?.grantId;
  return grantId ? openDelegatedGrant(grantId, { ownerUserId: actorUserId }) : null;
};

/** Why the grant does not cover the operation, as it is now; null when it does. */
export const grantRefusalFor = (
  grant: DelegatedGrant,
  operation: OperationDefinition,
  risk: OperationRisk,
): DelegatedGrantRefusal | null => {
  const allowed = grant.operations.find((item) => item.operationId === operation.id);
  if (!allowed) return 'not_in_grant';
  if (!isGrantableOperation(operation, risk)) return 'not_grantable';
  if (compareRisk(risk, grant.maxRisk) > 0) return 'risk_above_grant';
  if (hasBreakingChange(allowed, operation)) return 'breaking_change';
  return null;
};

export const grantRefusalMessage = (reason: DelegatedGrantRefusal): string => DELEGATED_GRANT_REFUSAL_MESSAGES[reason];

/** Uses go to the call log; the grant keeps only the time of the last one. */
export const markDelegatedGrantUsed = async (grantId: string): Promise<void> => {
  await model().update({ lastUsedAt: new Date() }, { where: { grantKey: grantId } });
};

/** A refused use is a record event of the grant (what was tried, never its arguments). */
export const recordDelegatedGrantRefusal = async (
  grantId: string,
  reason: DelegatedGrantRefusal,
  actorUserId: number | undefined,
  operationId?: string,
): Promise<void> => {
  const runId = currentRunAttribution()?.runId;
  await emitRecordEvent({
    subjectKind: DELEGATED_GRANT_SUBJECT,
    subjectId: grantId,
    eventKind: 'access.denied',
    source: 'patch',
    outcome: 'denied',
    actorKind: 'agent',
    actorUserId: actorUserId ?? null,
    inProcess: true,
    idempotencyKey: `grant-refused:${randomUUID()}`,
    ...(runId ? { sourceRef: `agent:${runId}` } : {}),
    payload: { reason, ...(operationId ? { operationId } : {}) },
  });
};

/** Unasked writes of runs in this process that the call log may not show yet. */
const unaskedWritesHere = new Map<string, number>();

/**
 * Whether this run may do one more write without asking. The call log counts what earlier parts of
 * the run did, also in another process; `reserve` takes the write before it is sent.
 */
export const runMayWriteUnasked = async (grantId: string, reserve: boolean): Promise<boolean> => {
  const runId = currentRunAttribution()?.runId;
  const run = runId ? await readAgentRun(runId) : null;
  if (!runId || !run?.startedAt) return false;
  const logged = await apiCatalogRepository.countPreApprovedCalls(grantId, new Date(run.startedAt));
  const used = Math.max(logged, unaskedWritesHere.get(runId) ?? 0);
  if (used >= DELEGATED_GRANT_MAX_UNASKED_WRITES) return false;
  if (reserve) {
    if (unaskedWritesHere.size >= 1_000) unaskedWritesHere.delete(unaskedWritesHere.keys().next().value!);
    unaskedWritesHere.set(runId, used + 1);
  }
  return true;
};
