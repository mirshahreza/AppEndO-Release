import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { runWithRunAttribution } from '../../../../../core/ai/agent/runAttribution';
import { createPhase1ToolRegistry } from '../../../../../core/ai/tools/ToolRegistry';
import type { ToolParameterSchema } from '../../../../../core/ai/tools/ToolRegistry';
import type { ToolResult } from '../../../../../shared/api/contracts/ai/agentTypes';
import type { AssistantAudienceScope } from '../../../../../shared/api/contracts/ai/assistantAudience';
import type { AiCapabilityPackId } from '../../../../../shared/api/contracts/ai/capabilityPacks';
import { registerBuiltinCapabilityPacks } from '../builtin';
import { assertAgentMayWork } from '../../agentStopGate';
import type { OpenMcpClient } from '../../mcpClients.service';
import { AGENT_PACK_TOOL_GROUPS } from '../builtin/agentPackRuntime';
import { listEdgeModels } from '../../../data-api/edgeModelStore';
import { createModelBoundToolResultGuard, type ModelBoundToolResultGuard } from '../../privacy/cloudModelPrivacy';
import { INCLUDE_ROWS_FOR_MODEL_ARG } from '../../privacy/dataResultForChat';
import { inboundToolAllowed } from './inboundToolAccess';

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

export const createInboundPackToolRegistry = (
  packIds: readonly AiCapabilityPackId[],
  audience?: AssistantAudienceScope,
) => {
  const registry = createPhase1ToolRegistry('agent', [...AGENT_PACK_TOOL_GROUPS], undefined, audience);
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

const refusal = (error: string, summary: string): ToolResult => ({ ok: false, summary, error });

/**
 * Offers the pack tools this program may call and returns their names. #203 — each runs as the user
 * of the key, whose access `requireInboundMcpClient` read for this same request.
 */
export const wireInboundBuiltinPackTools = (
  server: McpServer,
  client: OpenMcpClient,
  packIds: readonly AiCapabilityPackId[],
): string[] => {
  const registry = createInboundPackToolRegistry(packIds, client.audience);
  const offered: string[] = [];
  const context = { docAccessPrincipal: client.principal, actorUserId: client.ownerUserId };

  registry.listDefinitions({ principal: client.principal }).forEach((definition) => {
    if (!inboundToolAllowed(definition.name, client.access)) {
      return;
    }

    const inputShape = toolParametersToZodShape(inboundToolParameters(definition.parameters));
    const returnsRows = INCLUDE_ROWS_FOR_MODEL_ARG in definition.parameters.properties;
    const call = async (execArgs: Record<string, unknown>): Promise<ToolResult> => {
      await assertAgentMayWork({ userId: client.ownerUserId });
      // Nobody is there to approve. An operation is decided by its risk and the key, in the executor.
      if (await registry.approvalFor(definition.name, execArgs, context)) {
        return refusal('approval_required', 'This needs the approval of the user. They can do it in the app.');
      }
      return registry.execute(definition.name, execArgs, context);
    };
    server.tool(
      definition.name,
      returnsRows ? `${definition.description}${INBOUND_ROWS_DESCRIPTION_NOTE}` : definition.description,
      inputShape,
      async (args) => {
        const execArgs = inboundToolArguments(definition.parameters, args as Record<string, unknown>);
        const result = await runWithRunAttribution({ runId: `mcp:${client.id}`, mcpClientId: client.id }, () => call(execArgs));
        return toolResultToMcpResponse(definition.name, execArgs, result);
      },
    );
    offered.push(definition.name);
  });

  return offered;
};
