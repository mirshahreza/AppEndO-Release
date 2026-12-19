import { describe, expect, it, vi } from 'vitest';
import { AgentService } from '../agent.service';

const resolveEntityBlock = vi.hoisted(() => vi.fn(async () => '## Attached record — Work Item #8'));
const auditLaunch = vi.hoisted(() => vi.fn());

vi.mock('../../../../core/ai/AiManager', () => ({
  aiManager: {
    // AI disabled: the run stops in resolveAgentRunContext, right after the CACL launch audit.
    getSettings: () => ({ enabled: false }),
    isModelToolsCapable: () => true,
  },
}));

vi.mock('../chatContextEntity.service', () => ({
  resolveChatContextEntityBlock: resolveEntityBlock,
}));

vi.mock('../chatContextEntityLaunchAudit', () => ({
  auditContextualChatLaunch: auditLaunch,
}));

describe('AgentService.runStream with an attached record (CACL)', () => {
  it('audits the first-turn launch without reading run messages before they exist', async () => {
    await expect(new AgentService().runStream(
      {
        mode: 'ask',
        messages: [{ role: 'user', content: 'Summarize this work item.' }],
        contextEntity: { type: 'work-item', id: 8 },
        contextResources: ['entity'],
      },
      1,
      () => {},
      { auth: { userId: 1 } as never },
    )).rejects.toMatchObject({ statusCode: 503 });

    expect(auditLaunch).toHaveBeenCalledOnce();
    expect(auditLaunch).toHaveBeenCalledWith(expect.objectContaining({
      contextEntity: { type: 'work-item', id: 8 },
      channel: 'agent',
    }));
  });
});
