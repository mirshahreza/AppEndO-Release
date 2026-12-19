/**
 * #31 decision 26 — in a product portal the assistant gets operations and data questions only:
 * the tool list is filtered by audience AND role, so an ADMIN or DEVELOPER in a product portal
 * gets no coding, raw data, Designer or workspace-memory tool either. Studio stays as it was.
 */
import { describe, expect, it, vi } from 'vitest';
import { createPhase1ToolRegistry } from '../../../../core/ai/tools/ToolRegistry';
import { registerBuiltinCapabilityPacks } from '../../ai/mcp/builtin';
import { AI_CAPABILITY_PACK_IDS } from '../../../../shared/api/contracts/ai/capabilityPacks';
import {
  PRODUCT_AUDIENCE_TOOL_NAMES,
  type AssistantAudienceScope,
} from '../../../../shared/api/contracts/ai/assistantAudience';
import type { AiNativeToolGroup } from '../../../../shared/api/contracts/ai/types';
import type { FunctionDocAccessPrincipal } from '../../../../shared/api/openapi/buildManagedFunctionOpenApi';

vi.mock('../../data-api/edgeApiStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureEdgeApiStoreDirs: vi.fn(),
}));
vi.mock('../../data-api/edgeModelStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureEdgeModelStoreDirs: vi.fn(),
}));
vi.mock('../../data-api/edgeModelStudioMetaStore', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureEdgeModelStudioMetaStoreDirs: vi.fn(),
}));
vi.mock('../../data-api/edgeCapabilityDeleteCleanup', () => ({
  reconcileDeletedEdgeCapabilities: vi.fn(),
}));

const ADMIN: FunctionDocAccessPrincipal = { isAdmin: true, roles: ['ADMIN'], userId: 1, isAuthenticated: true };
const DEVELOPER: FunctionDocAccessPrincipal = { isAdmin: false, roles: ['DEVELOPER'], userId: 2, isAuthenticated: true };
const REGULAR: FunctionDocAccessPrincipal = { isAdmin: false, roles: ['STAFF'], userId: 7, isAuthenticated: true };

const PRODUCT: AssistantAudienceScope = { audience: 'product', portal: 'shop' };
const STUDIO: AssistantAudienceScope = { audience: 'studio' };

const ALL_GROUPS: AiNativeToolGroup[] = ['standards', 'search', 'read', 'draft', 'plugins', 'data', 'context', 'git', 'openapi', 'jobs', 'edge', 'memory', 'cache', 'workflow', 'delegate'];

const buildRegistry = (audience?: AssistantAudienceScope) => {
  const registry = createPhase1ToolRegistry('agent', ALL_GROUPS, 'agent_lookup', audience);
  registerBuiltinCapabilityPacks(registry, [...AI_CAPABILITY_PACK_IDS]);
  registry.registerMcp({
    name: 'github__create_issue',
    description: 'External MCP tool.',
    serverId: 'github',
    originalName: 'create_issue',
    parameters: { type: 'object', properties: {} },
    execute: async () => ({ ok: true, summary: 'done' }),
  });
  return registry;
};

const listed = (audience: AssistantAudienceScope | undefined, principal: FunctionDocAccessPrincipal) => new Set(
  buildRegistry(audience).listDefinitions({ activePackIds: [...AI_CAPABILITY_PACK_IDS], principal }).map((tool) => tool.name),
);

const CODING_AND_RAW = ['read_file', 'search_codebase', 'git_commit', 'get_project_standards', 'query_readonly', 'describe_schema', 'list_data_sources', 'read_memory', 'write_memory', 'list_server_functions', 'designer_set_prop', 'get_openapi_spec'];

describe('tool list per audience x role', () => {
  it.each([['ADMIN', ADMIN], ['DEVELOPER', DEVELOPER], ['regular user', REGULAR]] as const)(
    'a product portal lists only product tools for %s',
    (_label, principal) => {
      const names = listed(PRODUCT, principal);
      for (const name of names) {
        expect(PRODUCT_AUDIENCE_TOOL_NAMES, name).toContain(name);
      }
      for (const name of CODING_AND_RAW) expect(names.has(name), name).toBe(false);
      expect(names.has('github__create_issue')).toBe(false);
      expect(names.has('find_operations')).toBe(true);
      expect(names.has('run_operation')).toBe(true);
      expect(names.has('offer_form')).toBe(true);
    },
  );

  it('Studio keeps today\'s list: coding and raw data tools for an admin, MCP tools included', () => {
    const names = listed(STUDIO, ADMIN);
    for (const name of ['read_file', 'search_codebase', 'query_readonly', 'find_operations', 'github__create_issue']) {
      expect(names.has(name), name).toBe(true);
    }
    expect(listed(undefined, ADMIN)).toEqual(names);
  });

  it('a Studio-only tool is refused in a product portal even for an admin, and runs nothing', async () => {
    const registry = buildRegistry(PRODUCT);
    for (const name of ['read_file', 'query_readonly', 'write_memory', 'github__create_issue']) {
      // eslint-disable-next-line no-await-in-loop
      const result = await registry.execute(name, { path: 'package.json', sql: 'SELECT 1', text: 'x' }, { docAccessPrincipal: ADMIN });
      expect(result, name).toEqual(expect.objectContaining({ ok: false, error: 'studio_only' }));
    }
    expect(await registry.approvalFor('github__create_issue', {}, { docAccessPrincipal: ADMIN })).toBeNull();
  });

  it('removes Studio links from a tool result before the model or the chat gets it', async () => {
    const registry = createPhase1ToolRegistry('agent', ['context'], 'agent_lookup', PRODUCT);
    registry.register({
      name: 'get_page_context',
      description: 'test',
      group: 'context',
      parameters: { type: 'object', properties: {} },
      execute: async () => ({ ok: true, summary: 'Open [users](/us/studio/users) or /studio/settings', data: { path: '/us/studio/shop/orders' } }),
    });
    const result = await registry.execute('get_page_context', {}, { docAccessPrincipal: REGULAR });
    expect(result).toEqual(expect.objectContaining({ ok: true, summary: 'Open users or ', data: { path: '/us/shop/orders' } }));
  });
});
