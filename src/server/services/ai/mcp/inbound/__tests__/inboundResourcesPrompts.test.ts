import { describe, expect, it } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { STUDIO_AUDIENCE_SCOPE } from '../../../../../../shared/api/contracts/ai/assistantAudience';
import {
  buildInboundAgentBriefPromptText,
  buildInboundCapabilityPackSnapshot,
  INBOUND_MCP_PROMPT_NAMES,
  INBOUND_MCP_RESOURCE_URIS,
  wireInboundResourcesAndPrompts,
  type InboundMcpOffer,
} from '../inboundResourcesPrompts';

const offer = (over: Partial<InboundMcpOffer> = {}): InboundMcpOffer => ({
  packIds: ['appendo-standards', 'appendo-git'], toolNames: ['get_project_standards'], audience: STUDIO_AUDIENCE_SCOPE, access: 'read', ...over,
});

describe('inboundResourcesPrompts', () => {
  it('names only the packs and tools really offered to the program', () => {
    expect(buildInboundCapabilityPackSnapshot(offer())).toEqual([
      expect.objectContaining({ id: 'appendo-standards', label: 'Project Standards', toolNames: ['get_project_standards'] }),
    ]);
  });

  it('tells the program as whom it works and what its key may do', () => {
    const read = buildInboundAgentBriefPromptText(offer());
    expect(read).toContain('You work as the user who made your key');
    expect(read).toContain('may only read');
    expect(read).toContain('get_project_standards');
    expect(read).not.toContain('git_status');
    expect(buildInboundAgentBriefPromptText(offer({ access: 'write' }))).toContain('A change runs at once');
  });

  it('gives the standards only to programs of those who build the app', () => {
    const server = () => new McpServer({ name: 'test', version: '1.0.0' }, { capabilities: { resources: {}, prompts: {} } });
    expect(wireInboundResourcesAndPrompts(server(), offer())).toEqual({ resourceCount: 2, promptCount: 2 });
    expect(wireInboundResourcesAndPrompts(server(), offer({ audience: { audience: 'product', portal: null } }))).toEqual({ resourceCount: 1, promptCount: 1 });
    expect(INBOUND_MCP_RESOURCE_URIS.projectStandards).toBe('appendo://project-standards');
    expect(INBOUND_MCP_PROMPT_NAMES.agentBrief).toBe('appendo_agent_brief');
  });
});
