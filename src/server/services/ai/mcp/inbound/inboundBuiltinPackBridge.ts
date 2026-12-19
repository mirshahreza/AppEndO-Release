import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { aiManager } from '../../../../../core/ai/AiManager';
import { createPhase1ToolRegistry } from '../../../../../core/ai/tools/ToolRegistry';
import type { ToolParameterSchema } from '../../../../../core/ai/tools/ToolRegistry';
import type { ToolResult } from '../../../../../shared/api/contracts/ai/agentTypes';
import {
  resolveDefaultCapabilityPackIds,
  type AiCapabilityPackId,
} from '../../../../../shared/api/contracts/ai/capabilityPacks';
import type { AiNativeToolGroup } from '../../../../../shared/api/contracts/ai/types';
import { registerBuiltinCapabilityPacks } from '../builtin';
import { AGENT_PACK_TOOL_GROUPS } from '../builtin/agentPackRuntime';
import { listEdgeModels } from '../../../data-api/edgeModelStore';
import { createModelBoundToolResultGuard, type ModelBoundToolResultGuard } from '../../privacy/cloudModelPrivacy';
import { INCLUDE_ROWS_FOR_MODEL_ARG } from '../../privacy/dataResultForChat';

/** Draft/git-write tools require agent confirm gate — not exposed on inbound MCP. */
export const INBOUND_MCP_EXCLUDED_TOOL_NAMES = new Set<string>([
  'draft_file_patch',
  'draft_component_layout',
  'draft_server_function',
  'git_commit',
  'git_checkout',
  'git_branch',
  'draft_github_issue',
  // #201 verify loop: shell/typecheck in an EndO sandbox — never for outside MCP clients.
  'verify_typecheck',
  'run_command',
]);

const INBOUND_DOC_ACCESS_PRINCIPAL = {
  isAdmin: true,
  roles: ['admin'],
} as const;

const jsonTypeToZod = (type: string): z.ZodTypeAny => {
  switch (type) {
    case 'number':
    case 'integer':
      return z.number();
    case 'boolean':
      return z.boolean();
    case 'array':
      return z.array(z.unknown());
    case 'object':
      return z.record(z.string(), z.unknown());
    default:
      return z.string();
  }
};

export const toolParametersToZodShape = (
  schema: ToolParameterSchema,
): Record<string, z.ZodTypeAny> => {
  const shape: Record<string, z.ZodTypeAny> = {};

  Object.entries(schema.properties).forEach(([key, property]) => {
    let field = jsonTypeToZod(property.type);
    if (property.description) {
      field = field.describe(property.description);
    }
    if (!schema.required?.includes(key)) {
      field = field.optional();
    }
    shape[key] = field;
  });

  return shape;
};

export const isInboundMcpToolExcluded = (toolName: string): boolean =>
  INBOUND_MCP_EXCLUDED_TOOL_NAMES.has(toolName);

export const resolveInboundCapabilityPackIds = (): AiCapabilityPackId[] => (
  resolveDefaultCapabilityPackIds(aiManager.getSettings()?.mcp.defaultCapabilityPackIds)
);

export const createInboundPackToolRegistry = (
  packIds: readonly AiCapabilityPackId[],
  allowedGroups: readonly AiNativeToolGroup[] = AGENT_PACK_TOOL_GROUPS,
) => {
  const registry = createPhase1ToolRegistry('agent', [...allowedGroups]);
  registerBuiltinCapabilityPacks(registry, packIds);
  return registry;
};

/**
 * #31 decision 27 — the outside MCP client may be a cloud model and we cannot know: it is treated
 * as one, so every result passes the same guard as the agent loop (personal values masked).
 */
const inboundToolResultGuard: ModelBoundToolResultGuard = createModelBoundToolResultGuard(
  { local: false },
  { listModels: listEdgeModels },
);

/**
 * #31 decision 17 — there is no chat table over MCP: data tools always return their rows (masked),
 * never the summary, so `includeRowsForModel` is not offered and is always on.
 */
export const inboundToolParameters = (schema: ToolParameterSchema): ToolParameterSchema => {
  if (!(INCLUDE_ROWS_FOR_MODEL_ARG in schema.properties)) return schema;
  const { [INCLUDE_ROWS_FOR_MODEL_ARG]: _omitted, ...properties } = schema.properties;
  return { ...schema, properties };
};

export const inboundToolArguments = (
  schema: ToolParameterSchema,
  args: Record<string, unknown>,
): Record<string, unknown> => (
  INCLUDE_ROWS_FOR_MODEL_ARG in schema.properties ? { ...args, [INCLUDE_ROWS_FOR_MODEL_ARG]: true } : args
);

const INBOUND_ROWS_DESCRIPTION_NOTE = ' Over MCP the rows are always returned to you, with personal values masked.';

export const toolResultToMcpResponse = (
  toolName: string,
  args: Record<string, unknown>,
  rawResult: ToolResult,
) => {
  const result = inboundToolResultGuard(toolName, args, rawResult);
  const payload = {
    ok: result.ok,
    summary: result.summary,
    data: result.data,
    error: result.error,
  };

  return {
    content: [{
      type: 'text' as const,
      text: JSON.stringify(payload, null, 2),
    }],
    isError: !result.ok,
  };
};

export const wireInboundBuiltinPackTools = (
  server: McpServer,
  packIds: readonly AiCapabilityPackId[],
): number => {
  const registry = createInboundPackToolRegistry(packIds);
  let registeredCount = 0;

  registry.listDefinitions().forEach((definition) => {
    if (isInboundMcpToolExcluded(definition.name)) {
      return;
    }

    const inputShape = toolParametersToZodShape(inboundToolParameters(definition.parameters));
    const returnsRows = INCLUDE_ROWS_FOR_MODEL_ARG in definition.parameters.properties;
    server.tool(
      definition.name,
      returnsRows ? `${definition.description}${INBOUND_ROWS_DESCRIPTION_NOTE}` : definition.description,
      inputShape,
      async (args) => {
        const execArgs = inboundToolArguments(definition.parameters, args as Record<string, unknown>);
        const result = await registry.execute(definition.name, execArgs, {
          docAccessPrincipal: INBOUND_DOC_ACCESS_PRINCIPAL,
        });
        return toolResultToMcpResponse(definition.name, execArgs, result);
      },
    );
    registeredCount += 1;
  });

  return registeredCount;
};
