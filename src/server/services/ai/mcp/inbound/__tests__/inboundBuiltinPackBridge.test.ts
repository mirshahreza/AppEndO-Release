import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { DEFAULT_AI_SETTINGS } from '../../../../../../shared/api/contracts/ai/constants';
import { DEFAULT_ENABLED_CAPABILITY_PACK_IDS } from '../../../../../../shared/api/contracts/ai/capabilityPacks';
import { aiManager } from '../../../../../../core/ai/AiManager';
import {
  createInboundPackToolRegistry,
  inboundToolArguments,
  inboundToolParameters,
  INBOUND_MCP_EXCLUDED_TOOL_NAMES,
  isInboundMcpToolExcluded,
  resolveInboundCapabilityPackIds,
  toolParametersToZodShape,
  toolResultToMcpResponse,
  wireInboundBuiltinPackTools,
} from '../inboundBuiltinPackBridge';

describe('inboundBuiltinPackBridge', () => {
  afterEach(() => {
    aiManager.reloadFromSettings(DEFAULT_AI_SETTINGS);
  });

  it('resolveInboundCapabilityPackIds falls back to session defaults', () => {
    aiManager.reloadFromSettings(DEFAULT_AI_SETTINGS);
    const packIds = resolveInboundCapabilityPackIds();
    expect(packIds).toEqual([...DEFAULT_ENABLED_CAPABILITY_PACK_IDS]);
    expect(packIds).toContain('appendo-files');
    expect(packIds).toContain('appendo-standards');
  });

  it('resolveInboundCapabilityPackIds uses ai.mcp.defaultCapabilityPackIds', () => {
    aiManager.reloadFromSettings({
      ...DEFAULT_AI_SETTINGS,
      mcp: {
        ...DEFAULT_AI_SETTINGS.mcp,
        defaultCapabilityPackIds: ['appendo-standards', 'appendo-openapi', 'invalid-pack'],
      },
    });

    expect(resolveInboundCapabilityPackIds()).toEqual(['appendo-standards', 'appendo-openapi']);
  });

  it('excludes confirm-gated draft and git-write tools', () => {
    [...INBOUND_MCP_EXCLUDED_TOOL_NAMES].forEach((toolName) => {
      expect(isInboundMcpToolExcluded(toolName)).toBe(true);
    });
    expect(isInboundMcpToolExcluded('read_file')).toBe(false);
    expect(isInboundMcpToolExcluded('git_status')).toBe(false);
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
    expect(names).toEqual(['get_project_standards', 'get_operator_page_edit_locks', 'run_tests', 'verify_typecheck', 'run_command']);
  });

  it('wireInboundBuiltinPackTools registers MCP tools on server', () => {
    aiManager.reloadFromSettings({
      ...DEFAULT_AI_SETTINGS,
      mcp: {
        ...DEFAULT_AI_SETTINGS.mcp,
        defaultCapabilityPackIds: ['appendo-standards'],
      },
    });

    const server = new McpServer({ name: 'test', version: '1.0.0' }, { capabilities: {} });
    const count = wireInboundBuiltinPackTools(server, ['appendo-standards']);
    // verify_typecheck and run_command (#201) are registered but never wired for outside MCP clients.
    expect(count).toBe(3);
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
