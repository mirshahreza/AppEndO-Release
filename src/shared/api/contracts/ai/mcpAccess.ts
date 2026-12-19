import type { AiAutonomyAccess } from './autonomyTiers';
import type { AiAutonomyEvalCeilings } from './evalAutonomy';
import type { AiMcpServerPublicConfig } from './types';
import type {
  AiAgentCapabilityScope,
  AiCapabilityPack,
  AiCapabilityPackId,
} from './capabilityPacks';

export type McpGrantResourceKind = 'builtin_pack' | 'external_mcp' | 'plugin_mcp';

type RoleMcpGrant = {
  roleName: string;
  resourceKind: McpGrantResourceKind;
  resourceId: string;
};

export type EffectiveMcpAccess = {
  adminBypass: boolean;
  packIds: AiCapabilityPackId[];
  mcpServerIds: string[];
};

export type McpAccessMePack = Pick<
  AiCapabilityPack,
  'id' | 'label' | 'description' | 'icon' | 'hasWriteTools'
>;

export type McpAccessMeResponse = {
  success: true;
  adminBypass: boolean;
  packs: McpAccessMePack[];
  mcpServers: AiMcpServerPublicConfig[];
  defaultScope: AiAgentCapabilityScope;
  /** #31 — autonomy tiers the chat may offer this user, and the one it starts at. */
  autonomy: AiAutonomyAccess;
  /**
   * #31 decision 20 — the highest tier per kind of work, from the eval's live pass rates. The chat
   * maps its page to a kind (`resolveRunEvalBarKeys`); the server caps a run the same way.
   */
  autonomyEvalCeilings: AiAutonomyEvalCeilings;
};

/** Snapshot injected into agent system context so the model knows allowed MCP scope. */
export type McpAccessContextSnapshot = {
  packLabels: string[];
  mcpServerLabels: string[];
};

const MCP_GRANT_RESOURCE_KINDS: readonly McpGrantResourceKind[] = [
  'builtin_pack',
  'external_mcp',
  'plugin_mcp',
] as const;

export const isMcpGrantResourceKind = (value: string): value is McpGrantResourceKind =>
  (MCP_GRANT_RESOURCE_KINDS as readonly string[]).includes(value);

export type McpAccessCatalogPack = McpAccessMePack;

export type McpAccessCatalogMcpServer = AiMcpServerPublicConfig & {
  resourceKind: 'external_mcp' | 'plugin_mcp';
};

export type McpAccessCatalogResponse = {
  success: true;
  packs: McpAccessCatalogPack[];
  mcpServers: McpAccessCatalogMcpServer[];
};

export type RoleMcpGrantInput = {
  resourceKind: McpGrantResourceKind;
  resourceId: string;
};

export type RoleMcpGrantsResponse = {
  success: true;
  roleName: string;
  adminBypass: boolean;
  grants: RoleMcpGrantInput[];
};

export type ReplaceRoleMcpGrantsPayload = {
  grants: RoleMcpGrantInput[];
};

export type ReplaceRoleMcpGrantsResponse = {
  success: true;
  roleName: string;
  grantCount: number;
};

export type ReplaceMcpResourceAccessControlPayload = {
  resourceKind: McpGrantResourceKind;
  accessControl: import('../server-functions/accessControl').FunctionAccessControl;
};

export type ReplaceMcpResourceAccessControlResponse = {
  success: true;
  resourceKind: McpGrantResourceKind;
  resourceId: string;
};
