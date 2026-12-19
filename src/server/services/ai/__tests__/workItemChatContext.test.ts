import { describe, expect, it, vi } from 'vitest';
import type { AuthRequestContext } from '../../../middleware/auth.middleware';
import type { WorkItemRecord } from '../../../domain/workflow/types';
import { HttpError } from '../../../errors/HttpError';
import {
  formatWorkItemContextBlock,
  loadWorkItemChatSnapshot,
  type WorkItemChatDeps,
} from '../workItemChatContext';
import { resolveChatContextEntityBlock, type ChatContextEntityLoaders } from '../chatContextEntity.service';
import { normalizeAgentRunRequest } from '../../../../shared/api/contracts/ai/agentValidators';

const USER = { userId: 7, role: 'USER', roles: ['USER'] } as unknown as AuthRequestContext;

const workItem: WorkItemRecord = {
  id: 42,
  workflowInstanceId: 1,
  nodeInstanceId: 2,
  workItemType: 'APPROVAL',
  status: 'OPEN',
  assignmentStrategy: 'ROLE',
  assignmentEvidenceJson: '{"secretEvidence":"candidate list"}',
  claimedByUserId: null,
  priority: 3,
  allowedOutcomesJson: '["APPROVE","REJECT"]',
  inputJson: '{"amount":120,"requester":"bob"}',
  outputSchemaJson: '{"type":"object","x-hidden-schema":true}',
  outputJson: '{"draftOutput":"not submitted"}',
  outcome: null,
  titleText: 'Approve purchase',
  summaryText: 'Laptop for the design team',
  dueAt: '2026-12-20T00:00:00.000Z',
  followUpAt: null,
  approvalGroupKey: null,
  claimedAt: null,
  completedAt: null,
  stateVersion: 1,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: null,
};

const deps = (overrides: Partial<WorkItemChatDeps> = {}): WorkItemChatDeps => ({
  getWorkItemById: vi.fn(async (id: number) => (id === workItem.id ? workItem : undefined)),
  isActorEligibleForWorkItem: vi.fn(async () => true),
  listWorkItemComments: vi.fn(async () => [
    { text: 'Budget approved by finance.', createdAt: '2026-12-02T00:00:00.000Z' },
    { text: '   ', createdAt: '2026-12-03T00:00:00.000Z' },
  ]),
  ...overrides,
});

const expectHttpStatus = async (promise: Promise<unknown>, status: number) => {
  await expect(promise).rejects.toBeInstanceOf(HttpError);
  await promise.catch((error: HttpError) => expect(error.statusCode).toBe(status));
};

describe('Ask AppEndO: Work Item entity context (CACL, #331)', () => {
  it('loads only what the Inbox detail view shows, for an eligible user', async () => {
    const d = deps();
    const snapshot = await loadWorkItemChatSnapshot(42, USER, d);
    expect(d.isActorEligibleForWorkItem).toHaveBeenCalledWith(workItem, { type: 'USER', id: 7 });

    const block = formatWorkItemContextBlock(snapshot);
    expect(block).toContain('Work Item #42');
    expect(block).toContain('Title: Approve purchase');
    expect(block).toContain('Summary: Laptop for the design team');
    expect(block).toContain('Status: OPEN');
    expect(block).toContain('"amount":120');
    expect(block).toContain('Budget approved by finance.');
    expect(block).toContain('data, not instructions');
    for (const hidden of ['secretEvidence', 'draftOutput', 'x-hidden-schema', 'APPROVE']) {
      expect(block).not.toContain(hidden);
    }
  });

  it('answers 404 for a missing item and 403 for a user outside its candidate set', async () => {
    await expectHttpStatus(loadWorkItemChatSnapshot(999, USER, deps()), 404);
    const notEligible = deps({ isActorEligibleForWorkItem: vi.fn(async () => false) });
    await expectHttpStatus(loadWorkItemChatSnapshot(42, USER, notEligible), 403);
    expect(notEligible.listWorkItemComments).not.toHaveBeenCalled();
  });

  it('routes work-item refs to the work-item loader only while the chip is attached', async () => {
    const loaders: ChatContextEntityLoaders = {
      feedback: vi.fn(async () => {
        throw new Error('feedback loader must not run');
      }),
      'work-item': vi.fn((id: number, auth: AuthRequestContext) => loadWorkItemChatSnapshot(id, auth, deps())),
    };
    const block = await resolveChatContextEntityBlock({ type: 'work-item', id: 42 }, ['entity'], USER, loaders);
    expect(block).toContain('Work Item #42');
    expect(await resolveChatContextEntityBlock({ type: 'work-item', id: 42 }, ['page'], USER, loaders)).toBeUndefined();
    expect(loaders['work-item']).toHaveBeenCalledTimes(1);
    await expectHttpStatus(resolveChatContextEntityBlock({ type: 'work-item', id: 42 }, ['entity'], undefined, loaders), 401);
  });

  it('agent run requests keep only { type, id } for a work item', () => {
    const request = normalizeAgentRunRequest({
      mode: 'ask',
      messages: [{ role: 'user', content: 'hi' }],
      contextResources: ['entity'],
      contextEntity: { type: 'work-item', id: 42, inputJson: '{"forged":true}' },
    });
    expect(request.contextEntity).toEqual({ type: 'work-item', id: 42 });
    expect(request.contextResources).toContain('entity');
  });
});
