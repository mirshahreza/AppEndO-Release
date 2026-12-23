import { fn, col, Op } from 'sequelize';
import { logger } from '../../../core/logging/Logger';
import { BUILT_IN_CATALOG_ID, RUNTIME_CATALOG_ID } from '../../../shared/api/contracts/api-catalog/types';
import { getAiAgentRunModel } from '../../domain/ai/aiControlPlaneSequelizeModels';
import { getApiCatalogModels } from '../../domain/api-catalog/apiCatalogSequelizeModels';
import { loadUsernameMap } from '../../domain/users/userQueryHelpers';
import { getUserNotificationModel } from '../../domain/users/userSequelizeModels';
import { operationRegistry } from '../api-catalog/operationRegistry';
import { dispatchNotificationForRole } from '../notifications/notificationDispatch';
import { agentNotice } from './agentNotices';

/**
 * #203 — tells admins when the assistant behaves unusually, so that they can use the emergency
 * stop. Every minute, on the worker leader only. It never stops anything itself: a busy day is not
 * an emergency, and a person decides. One notification per rule and target in six hours.
 */

export const AGENT_WATCH_SOURCE = 'ai.agent_watch';
export const AGENT_WATCH_RULES = {
  /** Changes made for one user in the window. */
  changes: 50,
  /** Operations refused to one user's runs in the window. */
  refusals: 30,
  /** Failed calls of one package's operations in the window, and at least half of its calls. */
  packageErrors: 20,
  /** Failed background runs in the longer window, and at least half of those that ended. */
  failedRuns: 10,
} as const;

const MINUTE_MS = 60_000;
const CALL_WINDOW_MS = 10 * MINUTE_MS;
const RUN_WINDOW_MS = 30 * MINUTE_MS;
const QUIET_MS = 6 * 60 * MINUTE_MS;

export type AgentAlert = { rule: keyof typeof AGENT_WATCH_RULES; target: string; count: number };
export type CallCount = { userId: string; operationId: string; approval: string; outcome: string; count: number };

const add = (map: Map<string, number>, key: string, count: number) => map.set(key, (map.get(key) ?? 0) + count);

/** The unusual in what was counted. `packageOf`: the package an operation belongs to. */
export const findAlerts = (
  calls: readonly CallCount[],
  runs: { failed: number; ended: number },
  packageOf: (operationId: string) => string | null,
): AgentAlert[] => {
  const changes = new Map<string, number>();
  const refusals = new Map<string, number>();
  const errors = new Map<string, number>();
  const reached = new Map<string, number>();
  for (const call of calls) {
    if (call.outcome === 'refused') {
      add(refusals, call.userId, call.count);
      continue;
    }
    // Only a call that changes something is ever approved.
    if (call.outcome === 'ok' && ['approved', 'pre_approved'].includes(call.approval)) add(changes, call.userId, call.count);
    const packageId = packageOf(call.operationId);
    if (!packageId) continue;
    add(reached, packageId, call.count);
    if (call.outcome === 'error') add(errors, packageId, call.count);
  }
  const over = (rule: AgentAlert['rule'], map: Map<string, number>): AgentAlert[] => (
    [...map].filter(([, count]) => count >= AGENT_WATCH_RULES[rule]).map(([target, count]) => ({ rule, target, count }))
  );
  return [
    ...over('changes', changes),
    ...over('refusals', refusals),
    ...over('packageErrors', errors).filter(({ target, count }) => count * 2 >= reached.get(target)!),
    ...(runs.failed >= AGENT_WATCH_RULES.failedRuns && runs.failed * 2 >= runs.ended ? [{ rule: 'failedRuns' as const, target: 'all', count: runs.failed }] : []),
  ];
};

const wasTold = async (alertKey: string, now: Date): Promise<boolean> => (await getUserNotificationModel().count({
  where: {
    source: AGENT_WATCH_SOURCE,
    createdAt: { [Op.gte]: new Date(now.getTime() - QUIET_MS) },
    metadataJson: { [Op.like]: `%"alertKey":"${alertKey}"%` },
  },
})) > 0;

export const watchAgentsOnce = async (now: Date = new Date()): Promise<AgentAlert[]> => {
  const calls = await getApiCatalogModels().callLog.findAll({
    attributes: ['userId', 'operationId', 'approval', 'outcome', [fn('COUNT', col('id')), 'count']],
    where: { createdAt: { [Op.gte]: new Date(now.getTime() - CALL_WINDOW_MS) } },
    group: ['userId', 'operationId', 'approval', 'outcome'],
    raw: true,
  }) as unknown as CallCount[];
  const endedSince = { trigger: 'job', endedAt: { [Op.gte]: new Date(now.getTime() - RUN_WINDOW_MS) } };
  const [failed, ended] = await Promise.all([
    getAiAgentRunModel().count({ where: { ...endedSince, status: 'failed' } }),
    getAiAgentRunModel().count({ where: { ...endedSince, status: { [Op.in]: ['completed', 'failed'] } } }),
  ]);
  const alerts = findAlerts(
    calls.map((call) => ({ ...call, userId: String(call.userId), count: Number(call.count) })),
    { failed, ended },
    (id) => {
      const catalogId = operationRegistry.get(id)?.catalogId;
      return catalogId && catalogId !== BUILT_IN_CATALOG_ID && catalogId !== RUNTIME_CATALOG_ID ? catalogId : null;
    },
  );
  const told: AgentAlert[] = [];
  for (const alert of alerts) {
    const alertKey = `${alert.rule}:${alert.target}`;
    // eslint-disable-next-line no-await-in-loop
    if (await wasTold(alertKey, now)) continue;
    const target = alert.rule === 'changes' || alert.rule === 'refusals'
      // eslint-disable-next-line no-await-in-loop
      ? (await loadUsernameMap([Number(alert.target)])).get(Number(alert.target)) ?? `#${alert.target}`
      : alert.target;
    // eslint-disable-next-line no-await-in-loop
    await dispatchNotificationForRole({
      roleId: 'ADMIN',
      // eslint-disable-next-line no-await-in-loop
      title: await agentNotice('unusual'),
      // eslint-disable-next-line no-await-in-loop
      body: `${await agentNotice(`unusual.${alert.rule}`, { target, count: alert.count })}\n${await agentNotice('unusual.action')}`,
      eventType: AGENT_WATCH_SOURCE,
      severity: 'warning',
      metadata: { alertKey, ...alert },
    });
    told.push(alert);
  }
  return told;
};

let timer: ReturnType<typeof setInterval> | null = null;

export const startAgentWatch = (): void => {
  if (timer) return;
  let busy = false;
  timer = setInterval(() => {
    if (busy) return;
    busy = true;
    void watchAgentsOnce()
      .catch((error: unknown) => logger.warn('AgentWatch', error instanceof Error ? error.message : String(error)))
      .finally(() => { busy = false; });
  }, MINUTE_MS);
  timer.unref?.();
};

export const stopAgentWatch = (): void => {
  if (timer) clearInterval(timer);
  timer = null;
};
