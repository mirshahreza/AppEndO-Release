import { capByAgent, type AgentDefinition, type AgentEventDefinition, type AgentRunLimits, type AgentSkillDefinition } from '../../../shared/api/contracts/ai/agentDefinition';
import { isProductAudience, type AssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';
import type { AgentOverride, AgentOverrideTargetKind } from '../../../shared/api/contracts/ai/agentOverride';
import { AI_AUTONOMY_TIERS } from '../../../shared/api/contracts/ai/autonomyTiers';
import { PRODUCT_ASSISTANT, STUDIO_ASSISTANT } from './coreAgentDefinitions';

export type PackageAgentContent = {
  packageId: string;
  agents: readonly AgentDefinition[];
  skills: readonly AgentSkillDefinition[];
  events?: readonly AgentEventDefinition[];
};

/** The definition with the admin's settings: narrowed by them, or added to; never widened. */
const withOverride = (agent: AgentDefinition, override: AgentOverride | undefined): AgentDefinition => {
  if (!override) return agent;
  const limits: AgentRunLimits = { ...agent.limits };
  for (const [key, value] of Object.entries(override.limits) as Array<[keyof AgentRunLimits, number]>) {
    limits[key] = capByAgent(value, agent.limits?.[key]);
  }
  const lower = override.autonomyMax && AI_AUTONOMY_TIERS.indexOf(override.autonomyMax) < AI_AUTONOMY_TIERS.indexOf(agent.autonomyMax);
  return {
    ...agent,
    limits,
    ...(lower ? { autonomyMax: override.autonomyMax! } : {}),
    ...(override.modelId ? { modelId: override.modelId } : {}),
    ...(override.extraInstructions ? { adminInstructions: override.extraInstructions } : {}),
  };
};

/**
 * #242 — every agent and skill this process knows. Definitions live in core code or in the package
 * ZIP, never in the database; the database holds only what an admin changed (`setOverrides`).
 */
export class AgentRegistry {
  private readonly agents = new Map<string, AgentDefinition>();

  private readonly packages = new Map<string, PackageAgentContent>();

  private overrides = new Map<string, AgentOverride>();

  private loads = 0;

  private revision = 0;

  constructor(core: readonly AgentDefinition[] = [STUDIO_ASSISTANT, PRODUCT_ASSISTANT]) {
    for (const definition of core) this.register(definition);
  }

  register(definition: AgentDefinition): void {
    if (this.agents.has(definition.key)) {
      throw new Error(`Agent registry: duplicate agent key "${definition.key}".`);
    }
    this.agents.set(definition.key, definition);
  }

  /** Replaces everything one package brings. A package whose key or portal is taken by another is refused. */
  registerPackage(content: PackageAgentContent): void {
    const others = [...this.packages.values()].filter((item) => item.packageId !== content.packageId);
    for (const agent of content.agents) {
      if (this.agents.has(agent.key) || others.some((item) => item.agents.some((other) => other.key === agent.key))) {
        throw new Error(`Agent registry: duplicate agent key "${agent.key}".`);
      }
      const taken = agent.portal && others.flatMap((item) => item.agents).find((other) => other.portal === agent.portal);
      if (taken) throw new Error(`Agent registry: portal "${agent.portal}" already has the agent "${taken.key}".`);
    }
    for (const skill of content.skills) {
      if (others.some((item) => item.skills.some((other) => other.id === skill.id))) {
        throw new Error(`Agent registry: duplicate skill id "${skill.id}".`);
      }
    }
    this.packages.set(content.packageId, content);
  }

  /**
   * #203 — called around a change of what packages bring (operations, agents, skills, events), so
   * that nobody takes a package that is still being read for one that is gone.
   */
  beginPackageLoad(): () => void {
    this.loads += 1;
    let isOpen = true;
    return () => {
      if (!isOpen) return;
      isOpen = false;
      this.loads -= 1;
      this.revision += 1;
    };
  }

  /** Grows each time package content may have changed; null while it is being read. */
  get packageRevision(): number | null {
    return this.loads > 0 ? null : this.revision;
  }

  listEvents(): AgentEventDefinition[] {
    return [...this.packages.values()].flatMap((item) => [...(item.events ?? [])]).sort((left, right) => left.id.localeCompare(right.id));
  }

  getEvent(id: string): AgentEventDefinition | undefined {
    return this.listEvents().find((event) => event.id === id);
  }

  unregisterPackage(packageId: string): void {
    this.packages.delete(packageId);
  }

  /** Drops the content of every package that is not named (disabled or removed). */
  retainPackages(packageIds: ReadonlySet<string>): void {
    for (const packageId of [...this.packages.keys()]) {
      if (!packageIds.has(packageId)) this.packages.delete(packageId);
    }
  }

  setOverrides(overrides: readonly AgentOverride[]): void {
    this.overrides = new Map(overrides.map((item) => [`${item.targetKind}:${item.targetKey}`, item]));
  }

  getOverride(kind: AgentOverrideTargetKind, key: string): AgentOverride | undefined {
    return this.overrides.get(`${kind}:${key}`);
  }

  private isOn(kind: AgentOverrideTargetKind, key: string): boolean {
    return this.getOverride(kind, key)?.enabled ?? true;
  }

  private packageAgents(): AgentDefinition[] {
    return [...this.packages.values()].flatMap((item) => [...item.agents]);
  }

  /** The definition as written, without the admin's settings. */
  get(key: string): AgentDefinition | undefined {
    return this.agents.get(key) ?? this.packageAgents().find((agent) => agent.key === key);
  }

  /** The skills that are on. */
  listSkills(options?: { includeDisabled?: boolean }): AgentSkillDefinition[] {
    return [...this.packages.values()].flatMap((item) => [...item.skills])
      .filter((skill) => options?.includeDisabled || this.isOn('skill', skill.id))
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  getSkill(id: string): AgentSkillDefinition | undefined {
    return this.listSkills().find((skill) => skill.id === id);
  }

  list(): AgentDefinition[] {
    return [...this.agents.values(), ...this.packageAgents()].sort((left, right) => left.key.localeCompare(right.key));
  }

  /**
   * The agent that answers in a portal, with the admin's settings: the one the chat started with
   * while it is still installed and on, else the one a package brings for the portal, else the
   * core assistant.
   * The server decides the audience; the client never names an agent.
   */
  forAudience(scope: AssistantAudienceScope | null | undefined): AgentDefinition {
    const agent = this.pick(scope);
    return withOverride(agent, this.getOverride('agent', agent.key));
  }

  private pick(scope: AssistantAudienceScope | null | undefined): AgentDefinition {
    if (!isProductAudience(scope)) return STUDIO_ASSISTANT;
    const pinned = scope?.agentKey ? this.get(scope.agentKey) : undefined;
    if (pinned?.audience === 'product' && this.isOn('agent', pinned.key)) return pinned;
    const portal = scope?.portal?.toLowerCase();
    return (portal && this.packageAgents().find((agent) => agent.portal === portal && this.isOn('agent', agent.key))) || PRODUCT_ASSISTANT;
  }
}

export const agentRegistry = new AgentRegistry();
