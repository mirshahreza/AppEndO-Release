import type { Sequelize } from 'sequelize';
import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { serverText } from '../../../core/culture/serverText';
import { AGENT_STOPPED_CODE, type AgentStopScope } from '../../../shared/api/contracts/ai/agentStop';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { getAgentStopModel } from '../../domain/ai/agentStopSequelizeModels';
import { HttpError } from '../../errors/HttpError';
import { operationRegistry } from '../api-catalog/operationRegistry';

/**
 * #203 — the gate of the emergency stop. It is read from the database every time: before a run
 * starts or goes on, before every operation, and every few seconds while a run goes on, so a stop
 * holds in every process at once. A read that fails refuses: a stop must never be passed over.
 */

let testSequelize: Sequelize | null = null;

export const configureAgentStopsSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

export const agentStopsDb = (): Sequelize => testSequelize ?? getControlPlaneSequelize();

export type ActiveAgentStop = { scope: AgentStopScope; targetKey: string };

export const readActiveAgentStops = async (): Promise<ActiveAgentStop[]> => (
  await getAgentStopModel(agentStopsDb()).findAll({ attributes: ['scope', 'targetKey'], raw: true })
).map((row) => ({ scope: row.scope as AgentStopScope, targetKey: row.targetKey }));

/** What a piece of assistant work is about; a stop of any part of it holds the whole. */
export type AgentWork = {
  userId?: number;
  agentKey?: string | null;
  skillId?: string | null;
  operationIds?: readonly string[];
};

const packagesOf = (work: AgentWork): Set<string> => new Set([
  work.agentKey ? agentRegistry.get(work.agentKey)?.packageId : undefined,
  work.skillId ? agentRegistry.getSkill(work.skillId)?.packageId : undefined,
  // A package's catalog has the id of the package.
  ...(work.operationIds ?? []).map((id) => operationRegistry.get(id)?.catalogId),
].filter((id): id is string => Boolean(id)));

export const stopThatHolds = (stops: readonly ActiveAgentStop[], work: AgentWork): ActiveAgentStop | null => {
  if (stops.length === 0) return null;
  const packages = packagesOf(work);
  return stops.find((stop) => stop.scope === 'all'
    || (stop.scope === 'user' && work.userId !== undefined && stop.targetKey === String(work.userId))
    || (stop.scope === 'package' && packages.has(stop.targetKey))) ?? null;
};

export const AGENT_STOPPED_MESSAGE = 'An administrator has stopped the assistant for now.';

export class AgentStoppedError extends HttpError {
  readonly code = AGENT_STOPPED_CODE;

  constructor() {
    super(503, AGENT_STOPPED_MESSAGE);
    this.name = 'AgentStoppedError';
  }
}

export const assertAgentMayWork = async (work: AgentWork): Promise<void> => {
  if (stopThatHolds(await readActiveAgentStops(), work)) throw new AgentStoppedError();
};

/** What the user is told, in their language. Why it was stopped is for admins. */
export const agentStoppedText = (language?: string): Promise<string> => serverText('endo.work.reason.admin_stopped', language);
