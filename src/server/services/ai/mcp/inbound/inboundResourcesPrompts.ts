import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { PROJECT_STANDARDS } from '../../../../../config/projectStandards';
import {
  AI_CAPABILITY_PACK_BY_ID,
  type AiCapabilityPackId,
} from '../../../../../shared/api/contracts/ai/capabilityPacks';
import { isProductAudience, type AssistantAudienceScope } from '../../../../../shared/api/contracts/ai/assistantAudience';
import type { McpClientAccess } from '../../../../../shared/api/contracts/ai/mcpClient';
import { formatProjectStandardsContextBlock } from '../../../../../shared/api/contracts/ai/chatContextResources';

export const INBOUND_MCP_RESOURCE_URIS = {
  projectStandards: 'appendo://project-standards',
  capabilityPacks: 'appendo://capability-packs',
} as const;

export const INBOUND_MCP_PROMPT_NAMES = {
  projectStandards: 'project_standards',
  agentBrief: 'appendo_agent_brief',
} as const;

/** What one program gets: its packs, the tools really offered to it, and as whom. */
export type InboundMcpOffer = {
  packIds: readonly AiCapabilityPackId[];
  toolNames: readonly string[];
  audience: AssistantAudienceScope;
  access: McpClientAccess;
};

type InboundCapabilityPackSnapshot = {
  id: AiCapabilityPackId;
  label: string;
  description: string;
  toolNames: readonly string[];
};

export const buildInboundCapabilityPackSnapshot = (
  { packIds, toolNames }: Pick<InboundMcpOffer, 'packIds' | 'toolNames'>,
): InboundCapabilityPackSnapshot[] => (
  packIds.map((packId) => {
    const pack = AI_CAPABILITY_PACK_BY_ID[packId];
    return {
      id: packId,
      label: pack.label,
      description: pack.description,
      toolNames: pack.toolNames.filter((name) => toolNames.includes(name)),
    };
  }).filter((pack) => pack.toolNames.length > 0)
);

export const buildInboundAgentBriefPromptText = (offer: InboundMcpOffer): string => {
  const packs = buildInboundCapabilityPackSnapshot(offer);
  return [
    'You are connected to AppEndO over MCP. You work as the user who made your key, with their access and nothing more.',
    offer.access === 'write'
      ? 'Your key may read and change data. A change runs at once, without asking: be sure it is what the user wants.'
      : 'Your key may only read. To change data the user makes another key, or does it in the app.',
    'What needs the user there (sensitive operations, drafts, code changes) is not open to you: they do it in the app.',
    ...(offer.toolNames.includes('find_operations') ? ['To do something in the app, call find_operations first, then run_operation.'] : []),
    '',
    'Your tools:',
    ...packs.flatMap((pack) => pack.toolNames.map((toolName) => `- ${toolName} (${pack.label})`)),
  ].join('\n');
};

export const wireInboundResourcesAndPrompts = (
  server: McpServer,
  offer: InboundMcpOffer,
): {
  resourceCount: number;
  promptCount: number;
} => {
  // The standards are about building the app: not for programs of users who do not build it.
  const withStandards = !isProductAudience(offer.audience);
  if (withStandards) {
    server.registerResource(
      'project-standards',
      INBOUND_MCP_RESOURCE_URIS.projectStandards,
      {
        description: 'AppEndO project coding standards (machine-readable JSON from /api/project-standards).',
        mimeType: 'application/json',
      },
      async () => ({
        contents: [{
          uri: INBOUND_MCP_RESOURCE_URIS.projectStandards,
          mimeType: 'application/json',
          text: JSON.stringify(PROJECT_STANDARDS, null, 2),
        }],
      }),
    );

    server.registerPrompt(
      INBOUND_MCP_PROMPT_NAMES.projectStandards,
      {
        title: 'Project standards',
        description: 'Summarized AppEndO coding standards for external MCP clients.',
      },
      async () => ({
        messages: [{
          role: 'user',
          content: {
            type: 'text',
            text: formatProjectStandardsContextBlock(),
          },
        }],
      }),
    );
  }

  server.registerResource(
    'capability-packs',
    INBOUND_MCP_RESOURCE_URIS.capabilityPacks,
    {
      description: 'The capability packs and tools offered to this program.',
      mimeType: 'application/json',
    },
    async () => {
      const payload = {
        packIds: offer.packIds,
        packs: buildInboundCapabilityPackSnapshot(offer),
      };

      return {
        contents: [{
          uri: INBOUND_MCP_RESOURCE_URIS.capabilityPacks,
          mimeType: 'application/json',
          text: JSON.stringify(payload, null, 2),
        }],
      };
    },
  );

  server.registerPrompt(
    INBOUND_MCP_PROMPT_NAMES.agentBrief,
    {
      title: 'AppEndO agent brief',
      description: 'Overview of enabled inbound MCP tools and capability packs.',
    },
    async () => ({
      messages: [{
        role: 'user',
        content: {
          type: 'text',
          text: buildInboundAgentBriefPromptText(offer),
        },
      }],
    }),
  );

  return withStandards ? { resourceCount: 2, promptCount: 2 } : { resourceCount: 1, promptCount: 1 };
};
