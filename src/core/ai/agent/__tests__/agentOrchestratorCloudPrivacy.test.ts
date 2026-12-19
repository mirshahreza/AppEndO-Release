import { describe, expect, it } from 'vitest';
import { AgentOrchestrator } from '../AgentOrchestrator';
import { ToolRegistry } from '../../tools/ToolRegistry';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../../shared/api/contracts/ai/constants';
import type { AgentStreamEvent, ToolResult } from '../../../../shared/api/contracts/ai/agentTypes';
import type { IAiProvider } from '../../IAiProvider';

/**
 * #31 decisions 17 and 27 — the agent loop is the one boundary where tool results reach the model:
 * a cloud model gets personal values masked and never the UI attachment; the chat gets it all.
 */

const ROWS = [{ Id: 7, Mobile: '09121234567', NationalCode: '0012345678', Total: 12 }];

const dataResult: ToolResult = {
  ok: true,
  summary: 'Query returned 1 row(s).',
  data: { rowsSummary: { rowCount: 1, previewRows: ROWS } },
  uiAttachment: { kind: 'table', columns: ['Id', 'Mobile', 'NationalCode', 'Total'], rows: ROWS, rowCount: 1, truncated: false },
};

const runOnce = async (toolResultGuard?: ConstructorParameters<typeof AgentOrchestrator>[0]['toolResultGuard']) => {
  const seenByModel: string[] = [];
  let call = 0;
  const provider: IAiProvider = {
    getProviderName: () => 'mock',
    chat: async () => 'mock',
    chatWithTools: async (messages) => {
      call += 1;
      if (call === 1) return { toolCalls: [{ id: 'q1', name: 'fake_data_query', args: { dataSourceId: 'ds_none' } }] };
      for (const message of messages) {
        if (message.role === 'tool') seenByModel.push(String(message.content));
      }
      return { text: 'Done.' };
    },
  };
  const registry = new ToolRegistry({ mode: 'agent', allowedGroups: ['data'] });
  registry.register({
    name: 'fake_data_query',
    description: 'Returns rows.',
    group: 'data',
    parameters: { type: 'object', properties: { dataSourceId: { type: 'string' } } },
    execute: async () => dataResult,
  });
  const events: AgentStreamEvent[] = [];
  const orchestrator = new AgentOrchestrator({
    provider,
    modelId: 'cloud-model-not-in-settings',
    toolRegistry: registry,
    ...(toolResultGuard ? { toolResultGuard } : {}),
  });
  await orchestrator.run(
    [{ role: 'user', content: 'how many orders does customer 7 have?' }],
    { mode: 'agent', agentSettings: DEFAULT_AI_AGENT_SETTINGS },
    { onEvent: (event) => events.push(event) },
  );
  return { seenByModel: seenByModel.join('\n'), events };
};

describe('AgentOrchestrator — privacy toward cloud models', () => {
  it('masks personal values for a cloud model (unknown models count as cloud) and keeps the table for the UI only', async () => {
    const { seenByModel, events } = await runOnce();
    expect(seenByModel).toContain('«masked:phone»');
    expect(seenByModel).toContain('«masked:national_id»');
    expect(seenByModel).not.toContain('09121234567');
    expect(seenByModel).not.toContain('0012345678');
    expect(seenByModel).not.toContain('uiAttachment');
    expect(seenByModel).toContain('"Total":12');

    const toolResult = events.find((event) => event.type === 'tool_result');
    expect(toolResult?.type === 'tool_result' && toolResult.result.uiAttachment?.rows).toEqual(ROWS);
  });

  it('sends the values unmasked to a local model', async () => {
    const { seenByModel } = await runOnce((_name, _args, result) => result);
    expect(seenByModel).toContain('09121234567');
    expect(seenByModel).not.toContain('uiAttachment');
  });
});
