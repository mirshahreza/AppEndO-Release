import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AiCapabilityPackId } from '../../../../../shared/api/contracts/ai/capabilityPacks';
import type { OpenMcpClient } from '../../mcpClients.service';
import { wireInboundBuiltinPackTools } from './inboundBuiltinPackBridge';
import { wireInboundResourcesAndPrompts } from './inboundResourcesPrompts';

const APPENDO_INBOUND_MCP_SERVER_INFO = {
  name: 'appendo',
  version: '1.0.0',
} as const;

/** Inbound MCP server of one program: the tools of the packs its user has, as far as its key allows. */
export const createInboundMcpServer = (client: OpenMcpClient, packIds: readonly AiCapabilityPackId[]): McpServer => {
  const server = new McpServer(APPENDO_INBOUND_MCP_SERVER_INFO, {
    capabilities: {
      resources: {},
      prompts: {},
    },
  });
  const toolNames = wireInboundBuiltinPackTools(server, client, packIds);
  wireInboundResourcesAndPrompts(server, { packIds, toolNames, audience: client.audience, access: client.access });
  return server;
};
