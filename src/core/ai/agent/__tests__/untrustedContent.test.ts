import { describe, expect, it } from 'vitest';
import type { AgentMode } from '../../../../shared/api/contracts/ai/agentTypes';
import { ToolRegistry } from '../../tools/ToolRegistry';
import { runApprovedToolCall } from '../../tools/native/endoApprovalBroker';
import {
  decideUntrustedContentGate,
  runWithUntrustedContentGuard,
  untrustedContentSources,
} from '../untrustedContent';

const noArgs = { type: 'object' as const, properties: {} };
// #31 decision 22 — the shared workspace memory is for admins and developers.
const developer = { docAccessPrincipal: { isAdmin: false, roles: ['DEVELOPER'], isAuthenticated: true } };

const buildRegistry = (mode: AgentMode) => {
  const ran: string[] = [];
  const registry = new ToolRegistry({ mode, allowedGroups: ['search', 'memory', 'read'] });
  const native = (name: string, group: 'search' | 'memory' | 'read') => registry.register({
    name,
    description: name,
    group,
    parameters: noArgs,
    execute: async () => {
      ran.push(name);
      return { ok: true, summary: `${name} done` };
    },
  });
  native('fetch_url', 'search');
  native('web_search', 'search');
  native('write_memory', 'memory');
  native('read_file', 'read');
  registry.registerMcp({
    name: 'mcp_crm_update',
    description: 'outside server',
    serverId: 'crm',
    originalName: 'update',
    readOnly: true,
    parameters: noArgs,
    execute: async () => {
      ran.push('mcp_crm_update');
      return { ok: true, summary: 'updated' };
    },
  });
  return { registry, ran };
};

describe('untrusted-content gate', () => {
  it('allows everything until untrusted content arrives, and always in Ask mode for outside content', () => {
    expect(decideUntrustedContentGate({ toolName: 'web_search', source: 'native', mode: 'agent', untrustedSources: [] })).toBe('allow');
    expect(decideUntrustedContentGate({ toolName: 'web_search', source: 'native', mode: 'ask', untrustedSources: ['fetch_url'] })).toBe('allow');
  });

  it('closes outbound tools in Ask mode once records of the app were read', () => {
    const after = { source: 'native' as const, mode: 'ask' as const, untrustedSources: ['run_operation'] };
    for (const toolName of ['fetch_url', 'web_search', 'screenshot_url', 'http_request']) {
      expect(decideUntrustedContentGate({ toolName, ...after })).toBe('outbound_closed');
      // #327 P3: files and the record a chat was opened from count too.
      for (const source of ['attached_files', 'attached_record', 'query_readonly']) {
        expect(decideUntrustedContentGate({ toolName, ...after, untrustedSources: ['fetch_url', source] })).toBe('outbound_closed');
      }
    }
    expect(decideUntrustedContentGate({ toolName: 'run_operation', ...after })).toBe('allow');
  });

  it('closes outbound tools and asks for unasked writes after untrusted content', () => {
    const after = { mode: 'agent' as const, untrustedSources: ['run_operation'] };
    expect(decideUntrustedContentGate({ toolName: 'http_request', source: 'native', ...after })).toBe('outbound_closed');
    expect(decideUntrustedContentGate({ toolName: 'fetch_url', source: 'native', ...after })).toBe('outbound_closed');
    expect(decideUntrustedContentGate({ toolName: 'write_memory', source: 'native', ...after })).toBe('needs_approval');
    expect(decideUntrustedContentGate({ toolName: 'run_command', source: 'native', ...after })).toBe('needs_approval');
    expect(decideUntrustedContentGate({ toolName: 'run_tests', source: 'native', ...after })).toBe('needs_approval');
    expect(decideUntrustedContentGate({ toolName: 'anything', source: 'mcp', ...after })).toBe('needs_approval');
    expect(decideUntrustedContentGate({ toolName: 'read_file', source: 'native', ...after })).toBe('allow');
    // Operations ask on every write already; drafts are proposals the user accepts.
    expect(decideUntrustedContentGate({ toolName: 'run_operation', source: 'native', ...after })).toBe('allow');
    expect(decideUntrustedContentGate({ toolName: 'draft_file_patch', source: 'native', ...after })).toBe('allow');
  });
});

describe('ToolRegistry with the untrusted-content rule', () => {
  it('marks untrusted output, then closes outbound requests and refuses unasked writes with no one to ask', async () => {
    const { registry, ran } = buildRegistry('agent');
    await runWithUntrustedContentGuard(async () => {
      expect(await registry.execute('write_memory', {}, developer)).toMatchObject({ ok: true });
      expect(await registry.execute('read_file', {}, {})).not.toHaveProperty('untrusted');

      const fetched = await registry.execute('fetch_url', {}, {});
      expect(fetched).toMatchObject({ ok: true, untrusted: true });
      expect(untrustedContentSources()).toEqual(['fetch_url']);

      expect(await registry.execute('web_search', {}, {})).toMatchObject({ ok: false, error: 'outbound_closed_untrusted' });
      expect(await registry.execute('write_memory', {}, developer)).toMatchObject({ ok: false, error: 'approval_required' });
      expect(await registry.execute('mcp_crm_update', {}, {})).toMatchObject({ ok: false, error: 'approval_required' });
      expect(await registry.execute('read_file', {}, {})).toMatchObject({ ok: true });
    });
    expect(ran).toEqual(['write_memory', 'read_file', 'fetch_url', 'read_file']);
  });

  it('asks for approval before an unasked write, and runs it only as the approved call', async () => {
    const { registry, ran } = buildRegistry('agent');
    await runWithUntrustedContentGuard(async () => {
      expect(await registry.approvalFor('write_memory', { note: 'x' }, {})).toBeNull();
      await registry.execute('fetch_url', {}, {});
      expect(await registry.approvalFor('write_memory', { note: 'x' }, {})).toMatchObject({ kind: 'tool', subject: 'write_memory' });
      expect(await registry.approvalFor('read_file', {}, {})).toBeNull();
      expect(await registry.approvalFor('web_search', {}, {})).toBeNull();
      expect(await runApprovedToolCall('call-1', () => registry.execute('write_memory', {}, developer))).toMatchObject({ ok: true });
    });
    expect(ran).toEqual(['fetch_url', 'write_memory']);
  });

  it('treats an outside MCP tool as untrusted output', async () => {
    const { registry } = buildRegistry('agent');
    await runWithUntrustedContentGuard(async () => {
      expect(await registry.execute('mcp_crm_update', {}, {})).toMatchObject({ ok: true, untrusted: true });
      expect(untrustedContentSources()).toEqual(['mcp_crm_update']);
    });
  });

  it('does not gate Ask mode, which cannot write', async () => {
    const { registry, ran } = buildRegistry('ask');
    await runWithUntrustedContentGuard(async () => {
      await registry.execute('fetch_url', {}, {});
      expect(await registry.execute('web_search', {}, {})).toMatchObject({ ok: true });
    });
    expect(ran).toEqual(['fetch_url', 'web_search']);
  });

  it('shares the record with a nested run and starts clean for the next run', async () => {
    const { registry } = buildRegistry('agent');
    await runWithUntrustedContentGuard(async () => {
      await runWithUntrustedContentGuard(async () => {
        await registry.execute('fetch_url', {}, {});
      });
      expect(untrustedContentSources()).toEqual(['fetch_url']);
    });
    await runWithUntrustedContentGuard(async () => {
      expect(untrustedContentSources()).toEqual([]);
      expect(await registry.execute('web_search', {}, {})).toMatchObject({ ok: true });
    });
  });
});
