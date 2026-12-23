import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiManager } from '../../../../core/ai/AiManager';
import { resolveAgentModelId } from '../../../../core/ai/agent/codingModelRoute';
import { agentRegistry } from '../../../../core/ai/agents/agentRegistry';
import { PRODUCT_ASSISTANT, STUDIO_ASSISTANT } from '../../../../core/ai/agents/coreAgentDefinitions';
import { agentInstructionsBlock, type AgentDefinition, type AgentSkillDefinition } from '../../../../shared/api/contracts/ai/agentDefinition';
import type { AiModelEntry } from '../../../../shared/api/contracts/ai/types';
import { getAgentOverrideModel } from '../../../domain/ai/agentOverrideSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  getRecordEventModel,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import {
  configureAgentOverridesSequelizeForTests,
  deletePackageAgentOverrides,
  listAgentCatalog,
  refreshAgentOverrides,
  saveAgentOverride,
} from '../agentOverrides.service';

/** #242 — the admin's settings narrow an agent or add to it, are recorded, and go with the package. */

const packageId = 'shop-demo';
const SHOP = { audience: 'product', portal: 'shop' } as const;
const agent: AgentDefinition = {
  ...PRODUCT_ASSISTANT, key: 'shop-demo.helper', packageId, portal: 'shop', instructions: 'Answer about orders.', limits: { maxIterations: 6 },
};
const skill = { id: 'shop-demo.reports.weekly', version: 1, packageId, titleKey: 't' } as AgentSkillDefinition;
const model = (id: string, over: Partial<AiModelEntry> = {}) => ({
  id, name: id, modelId: id, enabled: true, capabilities: { chat: true, tools: true }, ...over,
}) as AiModelEntry;
const save = (over: Record<string, unknown>) => saveAgentOverride({ targetKind: 'agent', targetKey: agent.key, enabled: true, ...over }, 7);

let sequelize: Sequelize;

beforeEach(async () => {
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false, pool: { max: 1, min: 1, idle: 60_000 } });
  configureRecordEventSequelizeForTests(sequelize);
  configureAgentOverridesSequelizeForTests(sequelize);
  await ensureRecordEventTables(sequelize);
  await getAgentOverrideModel(sequelize).sync();
  agentRegistry.registerPackage({ packageId, agents: [agent], skills: [skill] });
  vi.spyOn(aiManager, 'getSettings').mockReturnValue({ models: [model('good'), model('off', { enabled: false })] } as never);
});

afterEach(async () => {
  vi.restoreAllMocks();
  agentRegistry.unregisterPackage(packageId);
  agentRegistry.setOverrides([]);
  configureRecordEventSequelizeForTests(null);
  configureAgentOverridesSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

describe('agent settings', () => {
  it('narrow the agent of the next run and add instructions after its own', async () => {
    await save({ modelId: 'good', autonomyMax: 'ADVISOR_ONLY', extraInstructions: 'Be formal.', limits: { maxIterations: 50, maxTokensPerRun: 900 } });
    agentRegistry.setOverrides([]);
    await refreshAgentOverrides();
    const effective = agentRegistry.forAudience(SHOP);
    expect(effective).toMatchObject({
      key: agent.key, modelId: 'good', autonomyMax: 'ADVISOR_ONLY', limits: { maxIterations: 6, maxTokensPerRun: 900 },
    });
    const block = agentInstructionsBlock(effective)!;
    expect(block.indexOf('Answer about orders.')).toBeLessThan(block.indexOf('Be formal.'));
    // A core assistant with no settings is the definition itself.
    expect(agentRegistry.forAudience({ audience: 'studio' })).toBe(STUDIO_ASSISTANT);
  });

  it('cannot raise autonomy above the definition', () => {
    agentRegistry.registerPackage({ packageId, agents: [{ ...agent, autonomyMax: 'CO_PILOT' }], skills: [] });
    agentRegistry.setOverrides([{ targetKind: 'agent', targetKey: agent.key, enabled: true, modelId: null, autonomyMax: 'AUTOPILOT', extraInstructions: null, limits: {} }]);
    expect(agentRegistry.forAudience(SHOP).autonomyMax).toBe('CO_PILOT');
  });

  it('turn an agent off, also for a chat that started with it, and a skill off', async () => {
    await save({ enabled: false });
    expect(agentRegistry.forAudience(SHOP)).toBe(PRODUCT_ASSISTANT);
    expect(agentRegistry.forAudience({ ...SHOP, agentKey: agent.key })).toBe(PRODUCT_ASSISTANT);
    await save({ targetKind: 'skill', targetKey: skill.id, enabled: false });
    expect(agentRegistry.listSkills()).toEqual([]);
    expect((await listAgentCatalog()).find((item) => item.key === skill.id)).toMatchObject({ override: { enabled: false } });
  });

  it('refuse what does not fit the target', async () => {
    await expect(save({ modelId: 'off' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(save({ limits: { maxIterations: 0 } })).rejects.toMatchObject({ statusCode: 400 });
    await expect(save({ instructions: 'replace' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(save({ targetKey: STUDIO_ASSISTANT.key, enabled: false })).rejects.toMatchObject({ statusCode: 400 });
    await expect(save({ targetKey: 'shop-demo.none' })).rejects.toMatchObject({ statusCode: 404 });
    await expect(save({ targetKind: 'skill', targetKey: skill.id, modelId: 'good' })).rejects.toMatchObject({ statusCode: 400 });
    expect(await getAgentOverrideModel(sequelize).count()).toBe(0);
  });

  it('record each change, and leave no row when they go back to the definition or the package goes', async () => {
    await save({ extraInstructions: 'Be formal.' });
    await save({ extraInstructions: 'Be formal.' });
    await save({});
    const events = await getRecordEventModel(sequelize).findAll({ raw: true });
    expect(events.map((event) => [event.subjectId, event.field])).toEqual([
      [`agent:${agent.key}`, 'extraInstructions'], [`agent:${agent.key}`, 'extraInstructions'],
    ]);
    expect(await getAgentOverrideModel(sequelize).count()).toBe(0);

    await save({ enabled: false });
    await save({ targetKey: PRODUCT_ASSISTANT.key, extraInstructions: 'Stay short.' });
    await deletePackageAgentOverrides(packageId);
    expect((await getAgentOverrideModel(sequelize).findAll({ raw: true })).map((row) => row.targetKey)).toEqual([PRODUCT_ASSISTANT.key]);
  });
});

describe('the model of an agent', () => {
  const choice = { defaultModelId: 'main', models: [model('main'), model('good'), model('picked'), model('off', { enabled: false })], needsTools: true };
  it('is used only when the user picked none and it can be used', () => {
    expect(resolveAgentModelId({ ...choice, agentModelId: 'good' })).toBe('good');
    expect(resolveAgentModelId({ ...choice, agentModelId: 'good', requestedModelId: 'main' })).toBe('good');
    expect(resolveAgentModelId({ ...choice, agentModelId: 'good', requestedModelId: 'picked' })).toBe('picked');
    expect(resolveAgentModelId({ ...choice, agentModelId: 'off' })).toBeUndefined();
    expect(resolveAgentModelId({ ...choice })).toBeUndefined();
  });
});
