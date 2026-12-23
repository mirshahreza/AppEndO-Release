import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Op, type Sequelize } from 'sequelize';
import { aiManager } from '../../../core/ai/AiManager';
import { currentRunAttribution, delegationIdOf } from '../../../core/ai/agent/runAttribution';
import { STUDIO_AUDIENCE_SCOPE, type AssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';
import {
  createMcpClientInputSchema,
  MCP_CLIENT_KEY_PREFIX,
  MCP_CLIENT_MAX_ACTIVE,
  type AdminMcpClient,
  type McpClientAccess,
  type McpClientRefusal,
  type MyMcpClient,
} from '../../../shared/api/contracts/ai/mcpClient';
import { principalMayUseRawData } from '../../../shared/api/contracts/ai/rawDataAccess';
import type { OperationRisk } from '../../../shared/api/contracts/api-catalog/types';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { toDbBigint } from '../../db/controlPlaneDbValues';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { getMcpClientModel, type McpClientAttributes } from '../../domain/ai/mcpClientSequelizeModels';
import { emitRecordEvent } from '../../domain/record-events/emitRecordEvent';
import { loadUsernameMap } from '../../domain/users/userQueryHelpers';
import { findAuthUserRecordById } from '../../domain/users/userRepository';
import { HttpError } from '../../errors/HttpError';
import type { DispatchIdentity } from '../api-catalog/inProcessDispatch';
import type { OperationDefinition } from '../api-catalog/operationRegistry';
import { signDelegatedAccessToken } from '../auth/token.service';
import { isGrantableOperation } from './delegatedGrants.service';

/**
 * #203 — outside programs (inbound MCP). Each has its own key, made by the user it works as and
 * never wider than that user. The key, the user and the admin's setting are read again for every
 * request and before every operation, so ending a key, a lock or a lost role holds at once.
 */

export const MCP_CLIENT_SUBJECT = 'base_ai_mcp_clients';
const DAY_MS = 86_400_000;
/** The time of the last use is written at most this often. */
const LAST_USED_STEP_MS = 60_000;

let testSequelize: Sequelize | null = null;

export const configureMcpClientsSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

const db = (): Sequelize => testSequelize ?? getControlPlaneSequelize();
const model = () => getMcpClientModel(db());

const iso = (value: Date | string | null): string | null => (value ? new Date(value).toISOString() : null);

/** The key is 256 random bits, so a plain hash is enough and can be looked up. */
const hashKey = (key: string): string => createHash('sha256').update(key).digest('hex');

const statusOf = (row: McpClientAttributes): MyMcpClient['status'] => {
  if (row.revokedAt) return 'revoked';
  return new Date(row.expiresAt).getTime() <= Date.now() ? 'expired' : 'active';
};

const toMyClient = (row: McpClientAttributes): MyMcpClient => ({
  id: row.clientKey,
  name: row.name,
  keyHint: row.keyHint,
  access: row.access === 'write' ? 'write' : 'read',
  status: statusOf(row),
  expiresAt: iso(row.expiresAt)!,
  lastUsedAt: iso(row.lastUsedAt),
  createdAt: iso(row.createdAt)!,
});

type UserRoles = { isAdmin?: boolean; roles?: readonly string[] };

/** The admin's setting: whether programs of a user with these roles may connect. */
export const mayUserConnectPrograms = (user: UserRoles): boolean => {
  const host = aiManager.getSettings()?.mcp.inboundHost;
  return host?.enabled === true && (host.whoMayConnect === 'everyone' || principalMayUseRawData(user));
};

/** Makes a key for the user themself. The secret is in the answer once and is not kept. */
export const createOwnMcpClient = async (
  body: unknown,
  owner: UserRoles & { userId: number },
): Promise<{ item: MyMcpClient; key: string }> => {
  const parsed = createMcpClientInputSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`).join('; '));
  if (!mayUserConnectPrograms(owner)) throw new HttpError(403, 'Connecting programs is not open to you.');
  const { name, access, days } = parsed.data;
  const key = `${MCP_CLIENT_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
  const clientKey = randomUUID();
  const expiresAt = new Date(Date.now() + days * DAY_MS);
  const ownerUserId = String(owner.userId);
  return db().transaction(async (transaction) => {
    const active = await model().count({ where: { ownerUserId, revokedAt: null, expiresAt: { [Op.gt]: new Date() } }, transaction });
    if (active >= MCP_CLIENT_MAX_ACTIVE) throw new HttpError(409, `You already have ${MCP_CLIENT_MAX_ACTIVE} active keys. End one first.`);
    const row = await model().create({
      clientKey, ownerUserId: toDbBigint(owner.userId) as unknown as string, name, keyHash: hashKey(key), keyHint: key.slice(-4), access, expiresAt,
    }, { transaction });
    await emitRecordEvent({
      subjectKind: MCP_CLIENT_SUBJECT,
      subjectId: clientKey,
      eventKind: 'created',
      source: 'patch',
      actorKind: 'user',
      actorUserId: owner.userId,
      payload: { name, access, expiresAt: expiresAt.toISOString() },
      transaction,
    });
    return { item: toMyClient(row.get({ plain: true }) as McpClientAttributes), key };
  });
};

export const listOwnMcpClients = async (ownerUserId: number): Promise<MyMcpClient[]> => (
  await model().findAll({ where: { ownerUserId: String(ownerUserId) }, order: [['createdAt', 'DESC'], ['id', 'DESC']] })
).map((row) => toMyClient(row.get({ plain: true }) as McpClientAttributes));

export const listMcpClientsForAdmin = async (page: number, pageSize: number): Promise<{ items: AdminMcpClient[]; totalCount: number }> => {
  const { rows, count } = await model().findAndCountAll({ order: [['createdAt', 'DESC'], ['id', 'DESC']], offset: (page - 1) * pageSize, limit: pageSize });
  const usernames = await loadUsernameMap(rows.map((row) => Number(row.ownerUserId)));
  return {
    totalCount: count,
    items: rows.map((row) => {
      const ownerUserId = Number(row.ownerUserId);
      return { ...toMyClient(row.get({ plain: true }) as McpClientAttributes), ownerUserId, ownerLabel: usernames.get(ownerUserId) ?? null };
    }),
  };
};

const revoke = async (clientId: string, where: { ownerUserId?: string }, actorUserId: number): Promise<MyMcpClient> => {
  const row = await model().findOne({ where: { clientKey: clientId, ...where } });
  if (!row) throw new HttpError(404, 'Key not found.');
  await db().transaction(async (transaction) => {
    const [changed] = await model().update(
      { revokedAt: new Date(), revokedByUserId: toDbBigint(actorUserId) as unknown as string },
      { where: { clientKey: clientId, revokedAt: null }, transaction },
    );
    if (changed !== 1) return;
    await emitRecordEvent({
      subjectKind: MCP_CLIENT_SUBJECT,
      subjectId: clientId,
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
  await row.reload();
  return toMyClient(row.get({ plain: true }) as McpClientAttributes);
};

export const revokeOwnMcpClient = (clientId: string, ownerUserId: number): Promise<MyMcpClient> => (
  revoke(clientId, { ownerUserId: String(ownerUserId) }, ownerUserId)
);

export const revokeMcpClientAsAdmin = (clientId: string, adminUserId: number): Promise<MyMcpClient> => revoke(clientId, {}, adminUserId);

/** Names of programs by id, for the call log. */
export const loadMcpClientNames = async (clientIds: readonly string[]): Promise<Map<string, string>> => {
  if (clientIds.length === 0) return new Map();
  const rows = await model().findAll({ attributes: ['clientKey', 'name'], where: { clientKey: { [Op.in]: [...clientIds] } } });
  return new Map(rows.map((row) => [row.clientKey, row.name]));
};

const REFUSALS: Record<McpClientRefusal, { status: number; message: string }> = {
  host_disabled: { status: 503, message: 'Inbound MCP host is disabled.' },
  unknown_key: { status: 401, message: 'Invalid MCP API key.' },
  revoked: { status: 401, message: 'This key was ended.' },
  expired: { status: 401, message: 'This key has expired.' },
  user_inactive: { status: 403, message: 'The account of this key is not active.' },
  password_change_required: { status: 403, message: 'The user of this key must change their password first.' },
  not_allowed: { status: 403, message: 'Programs of this user may not connect.' },
};

export class McpClientRefusedError extends HttpError {
  constructor(readonly reason: McpClientRefusal) {
    super(REFUSALS[reason].status, REFUSALS[reason].message);
    this.name = 'McpClientRefusedError';
  }
}

/** A key read just now, with its user as they are now. Good for one request or one operation. */
export type OpenMcpClient = {
  id: string;
  ownerUserId: number;
  access: McpClientAccess;
  principal: FunctionDocAccessPrincipal;
  audience: AssistantAudienceScope;
  identity: () => DispatchIdentity;
};

const open = async (where: { keyHash: string } | { clientKey: string }): Promise<OpenMcpClient> => {
  if (aiManager.getSettings()?.mcp.inboundHost?.enabled !== true) throw new McpClientRefusedError('host_disabled');
  const row = await model().findOne({ where });
  if (!row) throw new McpClientRefusedError('unknown_key');
  const status = statusOf(row);
  if (status !== 'active') throw new McpClientRefusedError(status);
  const user = await findAuthUserRecordById(Number(row.ownerUserId));
  if (!user || user.locked) throw new McpClientRefusedError('user_inactive');
  if (user.must_change_password) throw new McpClientRefusedError('password_change_required');
  const roles = user.roles.map((role) => role.toUpperCase());
  const principal = { isAdmin: roles.includes('ADMIN'), userId: user.id, email: user.email, roles };
  if (!mayUserConnectPrograms(principal)) throw new McpClientRefusedError('not_allowed');
  const id = row.clientKey;
  return {
    id,
    ownerUserId: user.id,
    access: row.access === 'write' ? 'write' : 'read',
    principal,
    // A program has no page. Studio tools are for those who work in Studio; others get the product ones.
    audience: principalMayUseRawData(principal) ? STUDIO_AUDIENCE_SCOPE : { audience: 'product', portal: null },
    identity: () => ({
      accessToken: signDelegatedAccessToken(
        { id: user.id, email: user.email, role: user.role, roles: user.roles },
        delegationIdOf({ mcpClientId: id })!,
      ),
      clientIp: null,
      userId: String(user.id),
    }),
  };
};

/** Opens the client of a key an outside program sent, and notes the use. */
export const openMcpClientByKey = async (key: string | undefined): Promise<OpenMcpClient> => {
  const client = await open({ keyHash: hashKey(key ?? '') });
  await model().update({ lastUsedAt: new Date() }, {
    where: { clientKey: client.id, [Op.or]: [{ lastUsedAt: null }, { lastUsedAt: { [Op.lt]: new Date(Date.now() - LAST_USED_STEP_MS) } }] },
  });
  return client;
};

/** The outside program this call belongs to, read again; null for a call that has none. */
export const openCurrentMcpClient = async (): Promise<OpenMcpClient | null> => {
  const clientId = currentRunAttribution()?.mcpClientId;
  return clientId ? open({ clientKey: clientId }) : null;
};

/** Why a program may not run the operation, for the program to read; null when it may. */
export const mcpClientRefusalFor = (
  client: Pick<OpenMcpClient, 'access'>,
  operation: Pick<OperationDefinition, 'id' | 'catalogId'>,
  risk: OperationRisk,
): string | null => {
  if (risk === 'read') return null;
  if (!isGrantableOperation(operation, risk)) return 'This operation runs only when the user is there. The user can do it in the app.';
  return client.access === 'write' ? null : 'This key may only read. The user can make a key that may also change data.';
};
