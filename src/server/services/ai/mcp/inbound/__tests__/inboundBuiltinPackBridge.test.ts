import { describe, expect, it } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { STUDIO_AUDIENCE_SCOPE } from '../../../../../../shared/api/contracts/ai/assistantAudience';
import type { OpenMcpClient } from '../../../mcpClients.service';
import {
  createInboundPackToolRegistry,
  inboundToolArguments,
  inboundToolParameters,
  toolParametersToZodShape,
  toolResultToMcpResponse,
  wireInboundBuiltinPackTools,
} from '../inboundBuiltinPackBridge';
import { inboundToolAllowed } from '../inboundToolAccess';

describe('inboundBuiltinPackBridge', () => {
  it('offers a read key only reading tools, and no key what needs a person', () => {
    expect(inboundToolAllowed('read_file', 'read')).toBe(true);
    expect(inboundToolAllowed('run_job', 'read')).toBe(false);
    expect(inboundToolAllowed('run_job', 'write')).toBe(true);
    for (const name of ['git_commit', 'draft_file_patch', 'run_command', 'a_new_tool']) {
      expect(inboundToolAllowed(name, 'write'), name).toBe(false);
    }
  });

  it('toolParametersToZodShape maps optional and required fields', () => {
    const shape = toolParametersToZodShape({
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Filter keyword' },
        limit: { type: 'integer' },
      },
      required: ['query'],
    });

    expect(shape.query).toBeDefined();
    expect(shape.limit).toBeDefined();
    expect(shape.query.safeParse(undefined).success).toBe(false);
    expect(shape.limit.safeParse(undefined).success).toBe(true);
  });

  it('createInboundPackToolRegistry registers standards pack tools', () => {
    const registry = createInboundPackToolRegistry(['appendo-standards']);
    const names = registry.listDefinitions().map((tool) => tool.name);
    expect(names).toEqual(['get_project_standards', 'get_base_component_guide', 'get_sandbox_reference', 'get_operator_page_edit_locks', 'run_tests', 'verify_typecheck', 'run_command']);
  });

  it('wireInboundBuiltinPackTools registers on the server what the key may call', () => {
    const client = (access: OpenMcpClient['access']): OpenMcpClient => ({
      id: 'k', ownerUserId: 7, access, principal: { isAdmin: false, roles: ['DEVELOPER'] }, audience: STUDIO_AUDIENCE_SCOPE,
      identity: () => ({ accessToken: 't', clientIp: null, userId: '7' }),
    });
    const wire = (access: OpenMcpClient['access']) => (
      wireInboundBuiltinPackTools(new McpServer({ name: 'test', version: '1.0.0' }, { capabilities: {} }), client(access), ['appendo-standards'])
    );
    const read = ['get_project_standards', 'get_base_component_guide', 'get_sandbox_reference', 'get_operator_page_edit_locks'];
    expect(wire('read')).toEqual(read);
    // verify_typecheck and run_command (#201) are registered but never wired for outside programs.
    expect(wire('write')).toEqual([...read, 'run_tests']);
  });
});

describe('inbound MCP privacy (#31 decisions 17 and 27)', () => {
  const schema = {
    type: 'object' as const,
    properties: { sql: { type: 'string' }, includeRowsForModel: { type: 'boolean', description: 'x' } },
    required: ['sql'],
  };

  it('always asks data tools for their rows and does not offer includeRowsForModel', () => {
    expect(Object.keys(inboundToolParameters(schema).properties)).toEqual(['sql']);
    expect(inboundToolArguments(schema, { sql: 'SELECT 1' })).toEqual({ sql: 'SELECT 1', includeRowsForModel: true });
    const plain = { type: 'object' as const, properties: { path: { type: 'string' } } };
    expect(inboundToolParameters(plain)).toBe(plain);
    expect(inboundToolArguments(plain, { path: 'a' })).toEqual({ path: 'a' });
  });

  it('masks personal values for the outside client (treated as a cloud model) and never sends the UI attachment', () => {
    const response = toolResultToMcpResponse('query_readonly', { dataSourceId: 'ds_x', includeRowsForModel: true }, {
      ok: true,
      summary: 'Query returned 1 row(s).',
      data: { rows: [{ id: 1, mobile: '09121234567', national_code: '0012345678', total: 4 }] },
      uiAttachment: { kind: 'table', columns: ['id'], rows: [{ id: 1, mobile: '09121234567' }], rowCount: 1, truncated: false },
    });
    const text = response.content[0]!.text;
    expect(text).toContain('«masked:phone»');
    expect(text).toContain('«masked:national_id»');
    expect(text).toContain('"total": 4');
    expect(text).not.toContain('09121234567');
    expect(text).not.toContain('uiAttachment');
    expect(text).not.toContain('rowsShownToUser');
  });
});
