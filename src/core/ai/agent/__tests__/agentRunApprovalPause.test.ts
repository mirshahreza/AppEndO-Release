import { describe, expect, it, vi } from 'vitest';
import { AgentOrchestrator } from '../AgentOrchestrator';
import type { IAiProvider } from '../../IAiProvider';
import { ToolRegistry, type NativeToolDefinition } from '../../tools/ToolRegistry';
import { isApprovedToolCall } from '../../tools/native/endoApprovalBroker';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../../shared/api/contracts/ai/constants';
import type { AgentStreamEvent } from '../../../../shared/api/contracts/ai/agentTypes';
import type { AgentRunConfig } from '../types';

/** #31 Phase 1 — a run that needs the user's approval stops, is saved, and goes on from where it was. */
const setup = () => {
  const ran: Array<{ name: string; approved: boolean }> = [];
  const tool = (name: string, needsApproval: boolean): NativeToolDefinition => ({
    name,
    description: `${name} tool`,
    group: 'standards',
    parameters: { type: 'object', properties: {} },
    execute: async () => {
      ran.push({ name, approved: isApprovedToolCall() });
      if (needsApproval && !isApprovedToolCall()) return { ok: false, error: 'approval_required', summary: 'needs approval' };
      return { ok: true, summary: `${name} done` };
    },
    ...(needsApproval ? { approval: async () => ({ kind: 'tool' as const, subject: name }) } : {}),
  } as unknown as NativeToolDefinition);
  const registry = new ToolRegistry({ mode: 'agent', allowedGroups: ['standards'] });
  registry.register(tool('get_project_standards', false));
  registry.register(tool('delete_everything', true));
  return { registry, ran };
};

const config = (extra: Partial<AgentRunConfig> = {}): AgentRunConfig => ({
  mode: 'agent',
  agentSettings: { ...DEFAULT_AI_AGENT_SETTINGS, maxIterations: 6, maxIterationsVibe: 6 },
  actorUserId: 7,
  ...extra,
} as AgentRunConfig);

const collect = (events: AgentStreamEvent[]) => ({ onEvent: (event: AgentStreamEvent) => events.push(event) });

const pausingProvider = () => {
  const chatWithTools = vi.fn()
    .mockResolvedValueOnce({
      toolCalls: [
        { id: 'call-read', name: 'get_project_standards', args: {} },
        { id: 'call-delete', name: 'delete_everything', args: {} },
      ],
    })
    .mockResolvedValue({ text: 'All done.', toolCalls: [] });
  const provider: IAiProvider = { getProviderName: () => 'mock', chat: vi.fn().mockResolvedValue(''), chatWithTools };
  return { provider, chatWithTools };
};

const pause = async () => {
  const { registry, ran } = setup();
  const { provider, chatWithTools } = pausingProvider();
  const events: AgentStreamEvent[] = [];
  const orchestrator = new AgentOrchestrator({ provider, modelId: 'mock', toolRegistry: registry });
  const result = await orchestrator.run([{ role: 'user', content: 'clean up' }], config(), collect(events));
  return { result, ran, events, chatWithTools };
};

describe('#31 approval pause and resume', () => {
  it('stops before the call that needs approval, after running the others, and saves where it was', async () => {
    const { result, ran, events, chatWithTools } = await pause();
    expect(ran).toEqual([{ name: 'get_project_standards', approved: false }]);
    expect(chatWithTools).toHaveBeenCalledTimes(1);
    expect(result.paused?.approvals).toEqual([expect.objectContaining({
      call: expect.objectContaining({ id: 'call-delete', name: 'delete_everything' }),
      ask: { kind: 'tool', subject: 'delete_everything' },
    })]);
    expect(events.filter((event) => event.type === 'approval_request')).toEqual([
      expect.objectContaining({ approvalId: result.paused!.approvals[0]!.approvalId, subject: 'delete_everything' }),
    ]);
    expect(JSON.stringify(result.paused!.messages)).toContain('get_project_standards done');
  });

  const resume = async (decision: 'approved' | 'denied') => {
    const { result } = await pause();
    const paused = result.paused!;
    const { registry, ran } = setup();
    const { provider, chatWithTools } = pausingProvider();
    chatWithTools.mockReset().mockResolvedValue({ text: 'All done.', toolCalls: [] });
    const events: AgentStreamEvent[] = [];
    const orchestrator = new AgentOrchestrator({ provider, modelId: 'mock', toolRegistry: registry });
    const resumed = await orchestrator.run(paused.messages, config({
      resume: { ...paused, decisions: { [paused.approvals[0]!.approvalId]: decision } },
    }), collect(events));
    const sent = JSON.stringify(chatWithTools.mock.calls[0]?.[0]);
    return { resumed, ran, sent, chatWithTools };
  };

  it('runs the approved call as approved, then goes on with the model', async () => {
    const { resumed, ran, sent } = await resume('approved');
    expect(ran).toEqual([{ name: 'delete_everything', approved: true }]);
    expect(resumed.paused).toBeUndefined();
    expect(resumed.text).toContain('All done.');
    expect(sent).toContain('delete_everything done');
  });

  it('runs nothing for a denied call and tells the model it was not approved', async () => {
    const { resumed, ran, sent } = await resume('denied');
    expect(ran).toEqual([]);
    expect(resumed.text).toContain('All done.');
    expect(sent).toContain('call-delete');
    expect(sent).not.toContain('delete_everything done');
  });
});

describe('#31 decision 18 — resume with the arguments the user edited', () => {
  it('runs the approved call with the edited arguments and tells the model', async () => {
    const received: Array<Record<string, unknown>> = [];
    const registry = new ToolRegistry({ mode: 'agent', allowedGroups: ['standards'] });
    registry.register({
      name: 'update_record',
      description: 'update_record tool',
      group: 'standards',
      parameters: { type: 'object', properties: {} },
      execute: async (args: Record<string, unknown>) => {
        received.push(args);
        return isApprovedToolCall() ? { ok: true, summary: 'updated' } : { ok: false, error: 'approval_required', summary: 'needs approval' };
      },
      approval: async () => ({ kind: 'api' as const, subject: 'core.records.update', form: { fields: [], values: {} } }),
      applyApprovedArguments: (args: Record<string, unknown>, approved: Record<string, unknown>) => ({ ...args, arguments: approved }),
    } as unknown as NativeToolDefinition);
    const chatWithTools = vi.fn()
      .mockResolvedValueOnce({ toolCalls: [{ id: 'call-update', name: 'update_record', args: { operationId: 'core.records.update', arguments: { title: 'model' } } }] })
      .mockResolvedValue({ text: 'All done.', toolCalls: [] });
    const provider: IAiProvider = { getProviderName: () => 'mock', chat: vi.fn().mockResolvedValue(''), chatWithTools };
    const events: AgentStreamEvent[] = [];
    const first = await new AgentOrchestrator({ provider, modelId: 'mock', toolRegistry: registry })
      .run([{ role: 'user', content: 'rename it' }], config(), collect(events));
    const paused = first.paused!;
    expect(events.find((event) => event.type === 'approval_request')).toMatchObject({ form: { fields: [], values: {} } });
    expect(received).toEqual([]);

    chatWithTools.mockReset().mockResolvedValue({ text: 'All done.', toolCalls: [] });
    const approvalId = paused.approvals[0]!.approvalId;
    const resumed = await new AgentOrchestrator({ provider, modelId: 'mock', toolRegistry: registry }).run(paused.messages, config({
      resume: {
        ...paused,
        decisions: { [approvalId]: 'approved' },
        approvedArguments: { [approvalId]: { arguments: { title: 'user' }, redacted: { title: 'user' } } },
      },
    }), collect([]));
    expect(received).toEqual([{ operationId: 'core.records.update', arguments: { title: 'user' } }]);
    expect(resumed.text).toContain('All done.');
    const sent = JSON.stringify(chatWithTools.mock.calls[0]?.[0]);
    expect(sent).toContain('argumentsEditedByUser');
    expect(sent).toContain('updated');
  });
});

describe('#203 the check before a run ends', () => {
  it('sends the model on once with the reminder, then lets it end', async () => {
    const { registry } = setup();
    const { provider, chatWithTools } = pausingProvider();
    chatWithTools.mockReset()
      .mockResolvedValueOnce({ text: 'What should the note say?', toolCalls: [] })
      .mockResolvedValue({ text: 'Saved.', toolCalls: [] });
    const beforeFinish = vi.fn(() => 'You did not use: orders.save.');
    const result = await new AgentOrchestrator({ provider, modelId: 'mock', toolRegistry: registry })
      .run([{ role: 'user', content: 'save it' }], config({ beforeFinish }), collect([]));
    expect(result.text).toContain('Saved.');
    expect(beforeFinish).toHaveBeenCalledTimes(1);
    expect(chatWithTools).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(chatWithTools.mock.calls[1]?.[0])).toContain('You did not use: orders.save.');
  });
});
