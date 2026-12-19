import { describe, expect, it } from 'vitest';
import { repairToolMessageSequence, sliceAgentMessagesForContext } from '../toolMessageSequence';
import type { AgentMessage } from '../types';

describe('repairToolMessageSequence', () => {
  it('removes orphan tool messages without a preceding assistant tool_calls turn', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'Build function' },
      {
        role: 'tool',
        name: 'get_project_standards',
        content: '{"ok":false}',
        toolCallId: 'call-1',
      },
    ];

    expect(repairToolMessageSequence(messages)).toEqual([
      { role: 'user', content: 'Build function' },
    ]);
  });

  it('keeps valid assistant tool_calls + tool response pairs', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'Build function' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'call-1', name: 'get_project_standards', args: { shard: 'vibe-server-function' } }],
      },
      {
        role: 'tool',
        name: 'get_project_standards',
        content: '{"ok":true}',
        toolCallId: 'call-1',
      },
    ];

    expect(repairToolMessageSequence(messages)).toEqual(messages);
  });

  it('trims assistant tool_calls when a tool response was pruned', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'Explore' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [
          { id: 'call-1', name: 'read_file', args: { path: 'a.ts' } },
          { id: 'call-2', name: 'read_file', args: { path: 'b.ts' } },
        ],
      },
      {
        role: 'tool',
        name: 'read_file',
        content: '{"ok":true,"summary":"same"}',
        toolCallId: 'call-1',
      },
    ];

    const repaired = repairToolMessageSequence(messages);
    expect(repaired).toHaveLength(3);
    expect(repaired[1]?.toolCalls).toEqual([
      { id: 'call-1', name: 'read_file', args: { path: 'a.ts' } },
    ]);
  });
});

describe('repairToolMessageSequence — calls waiting for approval (#31)', () => {
  it('keeps a turn whose only call waits for approval, with its provider record', () => {
    const providerContent = { provider: 'openai.responses', parts: [{ type: 'tool-call' }, { type: 'tool-approval-request' }] };
    const messages: AgentMessage[] = [
      { role: 'user', content: 'Build it' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'c1', name: 'run_command', args: { command: 'build' } }],
        approvalCallIds: ['c1'],
        providerContent,
      },
    ];
    const repaired = repairToolMessageSequence(messages);
    expect(repaired).toHaveLength(2);
    expect(repaired[1]!.toolCalls?.map((call) => call.id)).toEqual(['c1']);
    expect(repaired[1]!.providerContent).toBe(providerContent);
  });

  it('still drops a call with no result that never waited for approval', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'Build it' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'c1', name: 'run_command', args: {} }, { id: 'c2', name: 'read_file', args: {} }],
        approvalCallIds: ['c1'],
      },
    ];
    expect(repairToolMessageSequence(messages)[1]!.toolCalls?.map((call) => call.id)).toEqual(['c1']);
  });
});

describe('sliceAgentMessagesForContext', () => {
  it('does not start the tail slice on an orphan tool message', () => {
    const messages: AgentMessage[] = [
      { role: 'user', content: 'older' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'call-old', name: 'read_file', args: {} }],
      },
      {
        role: 'tool',
        name: 'read_file',
        content: '{"ok":true}',
        toolCallId: 'call-old',
      },
      { role: 'user', content: 'newer request' },
    ];

    const sliced = sliceAgentMessagesForContext(messages, 2);
    expect(sliced[0]?.role).not.toBe('tool');
    expect(sliced.some((message) => message.content === 'newer request')).toBe(true);
  });
});
