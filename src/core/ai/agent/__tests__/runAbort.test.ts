import { describe, expect, it, vi } from 'vitest';
import { AgentOrchestrator } from '../AgentOrchestrator';
import {
  AgentRunAbortedError,
  currentRunAbortSignal,
  runWithRunAbortSignal,
  throwIfRunAborted,
  withRunAbortSignal,
} from '../runAbort';
import type { IAiProvider } from '../../IAiProvider';
import { ToolRegistry } from '../../tools/ToolRegistry';
import type { NativeToolDefinition } from '../../tools/ToolRegistry';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../../shared/api/contracts/ai/constants';

describe('#31 runAbort — Stop really stops', () => {
  it('carries the run signal through async work and throws once aborted', async () => {
    const controller = new AbortController();
    await runWithRunAbortSignal(controller.signal, async () => {
      await Promise.resolve();
      expect(currentRunAbortSignal()).toBe(controller.signal);
      expect(() => throwIfRunAborted()).not.toThrow();
      controller.abort();
      expect(() => throwIfRunAborted()).toThrow(AgentRunAbortedError);
    });
    expect(currentRunAbortSignal()).toBeUndefined();
  });

  it('joins a local signal with the run signal', async () => {
    const run = new AbortController();
    const local = new AbortController();
    await runWithRunAbortSignal(run.signal, async () => {
      const joined = withRunAbortSignal(local.signal);
      expect(joined.aborted).toBe(false);
      run.abort();
      expect(joined.aborted).toBe(true);
    });
    expect(withRunAbortSignal(local.signal)).toBe(local.signal);
  });

  it('makes no further model or tool calls after Stop', async () => {
    const controller = new AbortController();
    const toolExecute = vi.fn(async () => {
      // The tool is running when the user presses Stop.
      controller.abort();
      return { ok: true, summary: 'done' };
    });
    const slowTool: NativeToolDefinition = {
      name: 'get_project_standards',
      description: 'test tool',
      group: 'standards',
      parameters: { type: 'object', properties: {} },
      execute: toolExecute,
    } as unknown as NativeToolDefinition;
    const registry = new ToolRegistry({ mode: 'agent', allowedGroups: ['standards'] });
    registry.register(slowTool);

    const chatWithTools = vi.fn().mockResolvedValue({
      toolCalls: [{ id: 'call-1', name: 'get_project_standards', args: {} }],
    });
    const provider: IAiProvider = {
      getProviderName: () => 'mock',
      chat: vi.fn().mockResolvedValue(''),
      chatWithTools,
    };
    const orchestrator = new AgentOrchestrator({ provider, modelId: 'mock', toolRegistry: registry });

    await expect(runWithRunAbortSignal(controller.signal, () => orchestrator.run(
      [{ role: 'user', content: 'loop forever' }],
      { mode: 'agent', agentSettings: { ...DEFAULT_AI_AGENT_SETTINGS, maxIterations: 10, maxIterationsVibe: 10 } },
    ))).rejects.toBeInstanceOf(AgentRunAbortedError);

    expect(toolExecute).toHaveBeenCalledTimes(1);
    expect(chatWithTools).toHaveBeenCalledTimes(1);
  });
});
