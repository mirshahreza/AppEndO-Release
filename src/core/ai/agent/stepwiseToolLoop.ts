import { randomUUID } from 'node:crypto';
import type { IAiProvider, ToolLoopRequest, ToolLoopResult } from '../IAiProvider';

/**
 * #31 — the same tool loop contract as the AI SDK adapter's `runToolLoop`, for a provider that
 * only answers one step at a time (scripted providers in the eval replay and tests). Every
 * provider built from Settings runs on the AI SDK and has `runToolLoop`, which also signs approval
 * requests and checks them on resume; this loop has no signatures, so it serves only providers
 * that are not models. Their approved calls run before the loop starts (the orchestrator).
 */
export const runStepwiseToolLoop = async (provider: IAiProvider, request: ToolLoopRequest): Promise<ToolLoopResult> => {
  const { chatWithTools, chatWithToolsStream } = provider;
  if (!chatWithTools && !chatWithToolsStream) {
    throw new Error(`Model provider "${provider.getProviderName()}" does not support tool calling.`);
  }
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const step = await request.prepareStep();
    const result = chatWithToolsStream
      ? await chatWithToolsStream.call(provider, step.messages, request.tools, step.systemContext, request.onTextDelta ?? (() => undefined))
      : await chatWithTools!.call(provider, step.messages, request.tools, step.systemContext);
    const toolCalls = result.toolCalls ?? [];
    const asks = await Promise.all(toolCalls.map((call) => request.needsApproval(call)));
    const awaitingApproval = new Set(toolCalls.filter((_call, index) => asks[index]).map((call) => call.id));
    const outcome = await request.handleTurn({ text: result.text ?? '', toolCalls, awaitingApproval });
    if (result.providerContent && toolCalls.length > 0) request.storeTurnContent(result.providerContent);
    if (awaitingApproval.size > 0) {
      return {
        approvalRequests: [...awaitingApproval].map((toolCallId) => ({ approvalId: `approval-${randomUUID()}`, toolCallId })),
      };
    }
    if (!outcome.continueLoop || toolCalls.length === 0) return { approvalRequests: [] };
  }
};
