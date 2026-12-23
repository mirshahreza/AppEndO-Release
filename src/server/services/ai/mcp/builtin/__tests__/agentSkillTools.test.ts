import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { agentRegistry } from '../../../../../../core/ai/agents/agentRegistry';
import { PRODUCT_ASSISTANT } from '../../../../../../core/ai/agents/coreAgentDefinitions';
import type { ToolExecutionContext } from '../../../../../../core/ai/agent/types';
import type { AgentSkillDefinition } from '../../../../../../shared/api/contracts/ai/agentDefinition';
import type { OperationExecutor } from '../../../../api-catalog/operationExecutor';
import { executeFindSkills, executeUseSkill } from '../agentSkillTools';

/** #242 — find_skills / use_skill: found by a Persian sentence, and only with access to every operation. */

const packageId = 'orders-demo';
const texts = (title: string, examples: string) => ({ title, examples });
const skill = (id: string, operations: string[], persian: string): AgentSkillDefinition => ({
  id: `${packageId}.${id}`,
  version: 1,
  packageId,
  titleKey: 't',
  examplesKey: 'e',
  texts: { us: texts(id, id), ir: texts(persian, persian), iq: texts(id, id) },
  summary: `Does ${id}.`,
  purpose: 'Use when asked.',
  input: { type: 'object', properties: {}, additionalProperties: false },
  instructions: 'Read the report, then write five lines.',
  operations,
  runModes: ['chat'],
  result: 'message',
  tests: [],
});
const WEEKLY = skill('reports.weekly', ['orders-demo.week'], 'گزارش هفتگی سفارش‌ها');
const REFUND = skill('refunds.open', ['orders-demo.week', 'orders-demo.refund'], 'برگشت پول سفارش');

const executorSeeing = (...ids: string[]) => ({
  visibleOperations: async () => ids.map((id) => ({ operation: { id, catalogId: packageId, summary: id, input: {} }, risk: 'read' })),
}) as unknown as OperationExecutor;
const context = (portal = 'orders'): ToolExecutionContext => ({
  mode: 'agent', allowedGroups: ['openapi'], actorUserId: 7, audience: { audience: 'product', portal },
});
const found = async (query: string, executor: OperationExecutor, portal?: string) => {
  const result = await executeFindSkills({ query }, context(portal), executor);
  return result.ok ? result.data.items.map((item) => item.id) : null;
};

beforeEach(() => {
  agentRegistry.registerPackage({
    packageId,
    skills: [WEEKLY, REFUND],
    agents: [{ ...PRODUCT_ASSISTANT, key: 'orders-demo.reader', packageId, portal: 'reader', skills: [WEEKLY.id] }],
  });
});
afterEach(() => agentRegistry.unregisterPackage(packageId));

describe('skills in chat', () => {
  it('finds a skill by a Persian sentence and loads its instructions and operations', async () => {
    const executor = executorSeeing('orders-demo.week', 'orders-demo.refund');
    expect((await found('گزارش هفتگی سفارش‌هایم را می‌خواهم', executor))?.[0]).toBe(WEEKLY.id);
    expect(await executeUseSkill({ skillId: WEEKLY.id }, context(), executor)).toMatchObject({
      ok: true, data: { instructions: WEEKLY.instructions, operations: [{ id: 'orders-demo.week' }] },
    });
  });

  it('hides a skill when the user may not run one of its operations', async () => {
    const executor = executorSeeing('orders-demo.week');
    expect(await found('برگشت پول سفارش', executor)).not.toContain(REFUND.id);
    expect(await executeUseSkill({ skillId: REFUND.id }, context(), executor)).toMatchObject({ ok: false, error: 'unknown_skill' });
  });

  it('gives an agent only the skills its definition names', async () => {
    const executor = executorSeeing('orders-demo.week', 'orders-demo.refund');
    expect(await found('سفارش', executor, 'reader')).toEqual([WEEKLY.id]);
  });
});
