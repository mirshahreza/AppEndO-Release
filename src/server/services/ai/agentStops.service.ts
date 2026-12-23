import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { logger } from '../../../core/logging/Logger';
import { agentStopInputSchema, type AgentStop, type AgentStopList, type AgentStopScope } from '../../../shared/api/contracts/ai/agentStop';
import { toDbBigint } from '../../db/controlPlaneDbValues';
import { getAgentStopModel, type AgentStopAttributes } from '../../domain/ai/agentStopSequelizeModels';
import { apiCatalogRepository } from '../../domain/api-catalog/apiCatalogRepository';
import { emitRecordEvent } from '../../domain/record-events/emitRecordEvent';
import { findAuthUserRecordById } from '../../domain/users/userRepository';
import { loadUsernameMap } from '../../domain/users/userQueryHelpers';
import { HttpError } from '../../errors/HttpError';
import { stopHeldLiveRuns } from './agentRuns';
import { agentStopsDb } from './agentStopGate';

/** #203 — the admin's side of the emergency stop: stop, lift, and what is stopped now. */

const SUBJECT_KIND = 'base_ai_agent_stops';
const model = () => getAgentStopModel(agentStopsDb());

const packageIds = async (): Promise<string[]> => [...new Set([
  ...agentRegistry.list().flatMap((agent) => (agent.packageId ? [agent.packageId] : [])),
  ...agentRegistry.listSkills({ includeDisabled: true }).map((skill) => skill.packageId),
  ...(await apiCatalogRepository.listCatalogs()).flatMap((catalog) => (catalog.packageId ? [catalog.packageId] : [])),
])].sort();

const toStops = async (rows: AgentStopAttributes[]): Promise<AgentStop[]> => {
  const userIds = rows.flatMap((row) => [row.createdByUserId, row.scope === 'user' ? row.targetKey : null])
    .flatMap((id) => (id ? [Number(id)] : []));
  const names = await loadUsernameMap([...new Set(userIds)]);
  return rows.map((row) => ({
    id: String(row.id),
    scope: row.scope as AgentStopScope,
    targetKey: row.targetKey,
    targetLabel: row.scope === 'user' ? names.get(Number(row.targetKey)) ?? null : null,
    reason: row.reason,
    createdByLabel: row.createdByUserId ? names.get(Number(row.createdByUserId)) ?? null : null,
    createdAt: new Date(row.createdAt).toISOString(),
  }));
};

export const listAgentStops = async (): Promise<AgentStopList> => {
  const rows = await model().findAll({ order: [['id', 'DESC']], raw: true });
  return { items: await toStops(rows as AgentStopAttributes[]), packages: await packageIds() };
};

const emitChange = (row: Pick<AgentStopAttributes, 'scope' | 'targetKey'>, stopped: boolean, actorUserId: number, reason: string | null, transaction: unknown) => (
  emitRecordEvent({
    subjectKind: SUBJECT_KIND,
    subjectId: row.targetKey ? `${row.scope}:${row.targetKey}` : row.scope,
    eventKind: 'config.changed',
    source: 'patch',
    field: 'stopped',
    fromValue: { value: !stopped },
    toValue: { value: stopped },
    ...(reason ? { reasonText: reason } : {}),
    actorUserId,
    transaction: transaction as never,
  })
);

const wakeWorker = async (): Promise<void> => {
  const { wakeJobWorker } = await import('../jobs/jobWorker.service');
  wakeJobWorker();
};

/** Stops the assistant for the target. Stopping again what is stopped changes nothing. */
export const stopAgents = async (body: unknown, actorUserId: number): Promise<AgentStop> => {
  const parsed = agentStopInputSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, `${issue?.path.join('.') || 'body'}: ${issue?.message ?? 'invalid'}`);
  }
  const { scope } = parsed.data;
  let targetKey = scope === 'all' ? '' : parsed.data.targetKey!;
  if (scope === 'user') {
    const userId = Number(targetKey);
    if (!Number.isSafeInteger(userId) || userId <= 0 || !(await findAuthUserRecordById(userId))) throw new HttpError(404, 'The user was not found.');
    targetKey = String(userId);
  }
  if (scope === 'package' && !(await packageIds()).includes(targetKey)) throw new HttpError(404, 'The package was not found.');
  const reason = parsed.data.reason || null;
  await agentStopsDb().transaction(async (transaction) => {
    if (await model().findOne({ where: { scope, targetKey }, transaction })) return;
    await model().create({ scope, targetKey, reason, createdByUserId: toDbBigint(actorUserId) as never }, { transaction });
    await emitChange({ scope, targetKey }, true, actorUserId, reason, transaction);
  });
  logger.warn('AgentStops', 'The assistant was stopped', { scope, targetKey, actorUserId });
  // Runs of this process at once; other processes see the stop on their next heartbeat.
  await stopHeldLiveRuns();
  const row = await model().findOne({ where: { scope, targetKey }, raw: true });
  if (!row) throw new HttpError(409, 'The stop was lifted meanwhile.');
  return (await toStops([row as AgentStopAttributes]))[0]!;
};

/** Lifts a stop; work that waited goes on. */
export const liftAgentStop = async (id: string, actorUserId: number): Promise<void> => {
  if (!/^\d{1,18}$/.test(id)) throw new HttpError(404, 'The stop was not found.');
  await agentStopsDb().transaction(async (transaction) => {
    const row = await model().findOne({ where: { id }, transaction });
    if (!row) throw new HttpError(404, 'The stop was not found.');
    await row.destroy({ transaction });
    await emitChange(row, false, actorUserId, null, transaction);
  });
  logger.info('AgentStops', 'A stop of the assistant was lifted', { id, actorUserId });
  await wakeWorker();
};
