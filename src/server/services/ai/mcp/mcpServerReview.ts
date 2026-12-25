import { createHash } from 'node:crypto';
import { aiManager } from '../../../../core/ai/AiManager';
import { AiValidationError } from '../../../../shared/api/contracts/ai/errors';
import type {
  AiMcpServerConfig,
  AiMcpServerReview,
  AiMcpServerReviewState,
  AiMcpToolReviewItem,
} from '../../../../shared/api/contracts/ai/types';

/**
 * #327 P4 — an external MCP server is used only after an administrator approved it: how it starts
 * (command and arguments, or address) and the exact definition of each of its tools. A tool whose
 * name, description or input changes later is off until it is approved again, since its description
 * is text the model follows. Approvals are in the settings (`ai.mcp.serverReviews`).
 */

export type McpToolDefinitionLike = { name: string; description?: string; inputSchema?: unknown; annotations?: unknown };

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

/** JSON with sorted keys: the same definition gives the same text. */
const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : 1))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};

export const hashMcpToolDefinition = (tool: McpToolDefinitionLike): string => sha256(stableJson({
  name: tool.name,
  description: tool.description,
  inputSchema: tool.inputSchema,
  annotations: tool.annotations,
}));

export const hashMcpToolList = (tools: readonly McpToolDefinitionLike[]): string => (
  sha256(tools.map(hashMcpToolDefinition).sort().join('\n'))
);

const packageOf = (server: AiMcpServerConfig): string | undefined => (
  (server as AiMcpServerConfig & { sourcePluginId?: string }).sourcePluginId
);

/** How a server starts. The environment of a package server counts too: it can change what the program runs. */
export const mcpServerFingerprint = (server: AiMcpServerConfig): string => sha256(stableJson({
  transport: server.transport,
  command: server.command?.trim(),
  args: server.args ?? [],
  url: server.url?.trim(),
  env: packageOf(server) ? server.env ?? {} : undefined,
}));

const currentReview = (server: AiMcpServerConfig): AiMcpServerReview | undefined => {
  const reviews = aiManager.getSettings()?.mcp?.serverReviews;
  const review = reviews && Object.hasOwn(reviews, server.id) ? reviews[server.id] : undefined;
  return review?.fingerprint === mcpServerFingerprint(server) ? review : undefined;
};

/** What the settings page shows of a server. */
export const mcpServerReviewState = (
  server: AiMcpServerConfig,
  review: AiMcpServerReview | undefined,
): AiMcpServerReviewState => {
  const fingerprint = mcpServerFingerprint(server);
  return {
    fingerprint,
    approved: review?.fingerprint === fingerprint && review.tools !== undefined,
    launch: server.transport === 'stdio' ? [server.command ?? '', ...(server.args ?? [])].join(' ') : server.url ?? '',
  };
};

/** A program a package brings starts only after an administrator approved that exact command. */
export const assertMcpServerMayStart = (server: AiMcpServerConfig): void => {
  if (server.transport !== 'stdio' || !packageOf(server) || currentReview(server)) return;
  throw new Error(`MCP server "${server.label}" of a package starts a program and is not approved yet. An administrator can review it in Settings, MCP servers.`);
};

/** The tools a run may use, and the names of those it may not. */
export const partitionReviewedMcpTools = <T extends { toolName: string; definitionHash: string }>(
  server: AiMcpServerConfig,
  tools: readonly T[],
): { usable: Array<T & { readOnly: boolean }>; refused: string[] } => {
  const review = currentReview(server);
  const usable: Array<T & { readOnly: boolean }> = [];
  const refused: string[] = [];
  tools.forEach((tool) => {
    const pinned = review?.tools && Object.hasOwn(review.tools, tool.toolName) ? review.tools[tool.toolName] : undefined;
    if (pinned !== tool.definitionHash) refused.push(tool.toolName);
    else usable.push({ ...tool, readOnly: review?.readOnlyTools?.includes(tool.toolName) ?? false });
  });
  return { usable, refused };
};

export const describeMcpToolsForReview = (
  tools: readonly McpToolDefinitionLike[],
  review: AiMcpServerReview | undefined,
): AiMcpToolReviewItem[] => tools.map((tool) => {
  const pinned = review?.tools && Object.hasOwn(review.tools, tool.name) ? review.tools[tool.name] : undefined;
  return {
    name: tool.name,
    description: tool.description ?? '',
    state: pinned === undefined ? 'new' : pinned === hashMcpToolDefinition(tool) ? 'approved' : 'changed',
    readOnly: review?.readOnlyTools?.includes(tool.name) ?? false,
  };
});

export const parseMcpServerReviewPayload = (
  payload: unknown,
): { fingerprint: string; toolsHash?: string; readOnlyTools: string[] } => {
  const input = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const fingerprint = typeof input.fingerprint === 'string' ? input.fingerprint.trim() : '';
  if (!fingerprint) throw new AiValidationError('fingerprint is required.');
  return {
    fingerprint,
    ...(typeof input.toolsHash === 'string' && input.toolsHash ? { toolsHash: input.toolsHash } : {}),
    readOnlyTools: Array.isArray(input.readOnlyTools)
      ? input.readOnlyTools.filter((name): name is string => typeof name === 'string')
      : [],
  };
};
