import type { Sequelize } from 'sequelize';
import { aiManager } from '../../../core/ai/AiManager';
import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { isAiModelChatCapable } from '../../../shared/api/contracts/ai/constants';
import { isAiAutonomyTier } from '../../../shared/api/contracts/ai/autonomyTiers';
import type { AgentRunLimits } from '../../../shared/api/contracts/ai/agentDefinition';
import {
  agentOverrideInputSchema,
  defaultAgentOverride,
  isDefaultAgentOverride,
  type AgentCatalogItem,
  type AgentOverride,
  type AgentOverrideTargetKind,
} from '../../../shared/api/contracts/ai/agentOverride';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { toDbBigint } from '../../db/controlPlaneDbValues';
import { getAgentOverrideModel, type AgentOverrideAttributes } from '../../domain/ai/agentOverrideSequelizeModels';
import { emitRecordEvent } from '../../domain/record-events/emitRecordEvent';
import { HttpError } from '../../errors/HttpError';

/**
 * #242 — the admin's settings of agents and skills (`base_ai_agent_overrides`). Every run reads
 * them first (`refreshAgentOverrides`), so a change holds from the next run on in every process.
 * A read that fails stops the run: going on could give an agent more than the admin allows.
 */

const SUBJECT_KIND = 'base_ai_agent_overrides';
const OVERRIDE_FIELDS = ['enabled', 'modelId', 'autonomyMax', 'extraInstructions', 'limits'] as const;

let testSequelize: Sequelize | null = null;

export const configureAgentOverridesSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

const db = (): Sequelize => testSequelize ?? getControlPlaneSequelize();
const model = () => getAgentOverrideModel(db());

const toOverride = (row: AgentOverrideAttributes): AgentOverride => ({
  targetKind: row.targetKind as AgentOverrideTargetKind,
  targetKey: row.targetKey,
  enabled: Boolean(row.enabled),
  modelId: row.modelId,
  autonomyMax: isAiAutonomyTier(row.autonomyMax) ? row.autonomyMax : null,
  extraInstructions: row.extraInstructions,
  limits: row.limits ? JSON.parse(row.limits) as AgentRunLimits : {},
});

/** Loads the settings into this process's registry; called before an agent is picked for a run. */
export const refreshAgentOverrides = async (): Promise<void> => {
  const rows = await model().findAll({ raw: true });
  agentRegistry.setOverrides((rows as AgentOverrideAttributes[]).map(toOverride));
};

export const listAgentCatalog = async (): Promise<AgentCatalogItem[]> => {
  await refreshAgentOverrides();
  const overrideOf = (kind: AgentOverrideTargetKind, key: string) => agentRegistry.getOverride(kind, key) ?? defaultAgentOverride(kind, key);
  return [
    ...agentRegistry.list().map((agent): AgentCatalogItem => ({
      targetKind: 'agent',
      key: agent.key,
      version: agent.version,
      titleKey: agent.titleKey,
      packageId: agent.packageId ?? null,
      canDisable: Boolean(agent.packageId),
      audience: agent.audience,
      portal: agent.portal ?? null,
      autonomyMax: agent.autonomyMax,
      limits: agent.limits ?? {},
      override: overrideOf('agent', agent.key),
    })),
    ...agentRegistry.listSkills({ includeDisabled: true }).map((skill): AgentCatalogItem => ({
      targetKind: 'skill',
      key: skill.id,
      version: skill.version,
      titleKey: skill.titleKey,
      packageId: skill.packageId,
      canDisable: true,
      audience: null,
      portal: null,
      autonomyMax: null,
      limits: {},
      override: overrideOf('skill', skill.id),
    })),
  ];
};

const parseInput = (body: unknown): AgentOverride => {
  const parsed = agentOverrideInputSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, `${issue?.path.join('.') || 'body'}: ${issue?.message ?? 'invalid'}`);
  }
  const { modelId, autonomyMax, extraInstructions, ...target } = parsed.data;
  const limits = Object.fromEntries(Object.entries(parsed.data.limits ?? {}).filter(([, value]) => value !== undefined)) as AgentRunLimits;
  return { ...target, modelId: modelId || null, autonomyMax: autonomyMax ?? null, extraInstructions: extraInstructions || null, limits };
};

const assertFitsTarget = (input: AgentOverride): void => {
  if (input.targetKind === 'skill') {
    if (!agentRegistry.listSkills({ includeDisabled: true }).some((skill) => skill.id === input.targetKey)) {
      throw new HttpError(404, `Skill "${input.targetKey}" was not found.`);
    }
    if (input.modelId || input.autonomyMax || Object.keys(input.limits).length > 0) {
      throw new HttpError(400, 'A skill has no model, autonomy or limits of its own; set them on the agent.');
    }
    return;
  }
  const agent = agentRegistry.get(input.targetKey);
  if (!agent) throw new HttpError(404, `Agent "${input.targetKey}" was not found.`);
  if (!input.enabled && !agent.packageId) throw new HttpError(400, 'The platform\'s own assistants cannot be turned off here.');
  if (!input.modelId) return;
  const entry = aiManager.getSettings()?.models.find((item) => item.id === input.modelId);
  if (!entry?.enabled || !isAiModelChatCapable(entry) || !entry.capabilities.tools) {
    throw new HttpError(400, 'modelId must be an enabled model that supports chat and tools.');
  }
};

/** Saves the whole settings of one target; settings that change nothing remove the row. */
export const saveAgentOverride = async (body: unknown, actorUserId: number): Promise<AgentOverride> => {
  const input = parseInput(body);
  assertFitsTarget(input);
  const where = { targetKind: input.targetKind, targetKey: input.targetKey };
  await db().transaction(async (transaction) => {
    const row = await model().findOne({ where, transaction });
    const before = row ? toOverride(row.get({ plain: true }) as AgentOverrideAttributes) : defaultAgentOverride(input.targetKind, input.targetKey);
    const changed = OVERRIDE_FIELDS.filter((field) => JSON.stringify(before[field]) !== JSON.stringify(input[field]));
    if (changed.length === 0) return;
    if (isDefaultAgentOverride(input)) {
      await row?.destroy({ transaction });
    } else {
      const values = {
        ...input,
        limits: Object.keys(input.limits).length > 0 ? JSON.stringify(input.limits) : null,
        updatedByUserId: toDbBigint(actorUserId),
        updatedAt: new Date(),
      };
      if (row) await row.update(values, { transaction });
      else await model().create(values, { transaction });
    }
    for (const field of changed) {
      await emitRecordEvent({
        subjectKind: SUBJECT_KIND,
        subjectId: `${input.targetKind}:${input.targetKey}`,
        eventKind: 'config.changed',
        source: 'patch',
        field,
        fromValue: { value: before[field] },
        toValue: { value: input[field] },
        actorUserId,
        transaction,
      });
    }
  });
  await refreshAgentOverrides();
  return agentRegistry.getOverride(input.targetKind, input.targetKey) ?? defaultAgentOverride(input.targetKind, input.targetKey);
};

/** An uninstalled package leaves no settings behind; its history stays in the record events. */
export const deletePackageAgentOverrides = async (packageId: string): Promise<void> => {
  const rows = await model().findAll({ attributes: ['id', 'targetKey'] });
  const ids = rows.filter((row) => row.targetKey.startsWith(`${packageId}.`)).map((row) => row.id);
  if (ids.length > 0) await model().destroy({ where: { id: ids } });
  await refreshAgentOverrides();
};
