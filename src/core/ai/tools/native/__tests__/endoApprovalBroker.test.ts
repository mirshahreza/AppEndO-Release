import { afterEach, describe, expect, it } from 'vitest';
import { normalizeAgentStreamEvent } from '../../../../../shared/api/contracts/ai/agentValidators';
import {
  configureEndoApprovalRecords,
  decideEndoApprovalRecord,
  endoToolApprovalSecret,
  hashApprovalDetail,
  isApprovedToolCall,
  openEndoApprovalRecord,
  runApprovedToolCall,
  settleEndoApprovalFromRecord,
  type EndoApprovalRecordInput,
} from '../endoApprovalBroker';
import { ENDO_RISKY_COMMAND_NAMES, endoRunCommandApproval, executeRunCommand } from '../endoVerifyTools';

/** #201 / #31 — risky actions need the user's approval; the model can never approve itself. */
describe('EndO approval broker (#201, #31)', () => {
  afterEach(() => {
    configureEndoApprovalRecords(null);
  });

  it('has risky commands that ask first, and run_command refuses them unless the call was approved', async () => {
    expect(ENDO_RISKY_COMMAND_NAMES).toEqual(expect.arrayContaining(['full-tests', 'build']));
    await expect(endoRunCommandApproval({ command: 'build' })).resolves.toMatchObject({ kind: 'command', subject: 'build' });
    await expect(endoRunCommandApproval({ command: 'typecheck' })).resolves.toBeNull();
    // No drafts → refused before anything runs; naming the command bypasses nothing.
    expect((await executeRunCommand({ command: 'build' })).ok).toBe(false);
  });

  it('marks only the approved call, for its own async work', async () => {
    expect(isApprovedToolCall()).toBe(false);
    await runApprovedToolCall('call-1', async () => {
      await Promise.resolve();
      expect(isApprovedToolCall()).toBe(true);
    });
    expect(isApprovedToolCall()).toBe(false);
  });

  it('accepts the tool kind on the approval card event', () => {
    expect(normalizeAgentStreamEvent({ type: 'approval_request', approvalId: 'a', kind: 'tool', subject: 'write_memory' }))
      .toMatchObject({ type: 'approval_request', kind: 'tool', subject: 'write_memory' });
  });

  describe('#31 approval records', () => {
    const fakeStore = () => {
      const opened: EndoApprovalRecordInput[] = [];
      const settled: Array<{ approvalId: string; userId: number; decision: string }> = [];
      const store = {
        open: async (record: EndoApprovalRecordInput) => {
          opened.push(record);
          return `rec-${opened.length}`;
        },
        decide: async (recordId: string, _userId: number, decision: 'approved' | 'denied') => {
          // The Workflow Engine reports the decision back with the record's own fields.
          await settleEndoApprovalFromRecord(opened[Number(recordId.slice(4)) - 1]!, decision);
        },
        close: async () => undefined,
      };
      configureEndoApprovalRecords({
        store,
        secret: Buffer.from('test-secret'),
        onSettled: async (decision) => {
          settled.push(decision);
        },
      });
      return { opened, settled };
    };

    it('opens a signed record, and a decision goes to the run', async () => {
      const { opened, settled } = fakeStore();
      const recordId = await openEndoApprovalRecord({
        approvalId: 'ap-1',
        userId: 7,
        ask: { kind: 'api', subject: 'core.users.delete', detail: '{"id":1}' },
        runId: 'run-1',
      });
      expect(recordId).toBe('rec-1');
      expect(opened[0]).toMatchObject({ approvalId: 'ap-1', userId: 7, kind: 'api', runId: 'run-1', detailHash: hashApprovalDetail('{"id":1}') });
      expect(opened[0]!.signature).toBeTruthy();
      await decideEndoApprovalRecord('rec-1', 7, 'approved');
      expect(settled).toEqual([{ approvalId: 'ap-1', userId: 7, decision: 'approved' }]);
    });

    it('ignores a record with a wrong signature', async () => {
      const { opened, settled } = fakeStore();
      await openEndoApprovalRecord({ approvalId: 'ap-2', userId: 7, ask: { kind: 'tool', subject: 'write_memory' } });
      const record = opened[0]!;
      await expect(settleEndoApprovalFromRecord({ ...record, subject: 'something else' }, 'approved')).resolves.toBe('bad_signature');
      await expect(settleEndoApprovalFromRecord({ ...record, userId: 8 }, 'approved')).resolves.toBe('bad_signature');
      await expect(settleEndoApprovalFromRecord({ ...record, signature: 'forged' }, 'approved')).resolves.toBe('bad_signature');
      expect(settled).toEqual([]);
      await expect(settleEndoApprovalFromRecord(record, 'denied')).resolves.toBe('resolved');
      expect(settled).toEqual([{ approvalId: 'ap-2', userId: 7, decision: 'denied' }]);
    });

    it('fails when the record cannot be opened', async () => {
      configureEndoApprovalRecords({
        store: { open: async () => { throw new Error('db down'); }, decide: async () => undefined, close: async () => undefined },
        secret: Buffer.from('s'),
      });
      await expect(openEndoApprovalRecord({ approvalId: 'ap-3', userId: 7, ask: { kind: 'tool', subject: 'run_job' } })).rejects.toThrow('db down');
    });

    it('derives the AI SDK approval secret from the server key', () => {
      configureEndoApprovalRecords({ store: { open: async () => 'r', decide: async () => undefined, close: async () => undefined }, secret: Buffer.from('k1') });
      const first = Buffer.from(endoToolApprovalSecret()).toString('hex');
      configureEndoApprovalRecords({ store: { open: async () => 'r', decide: async () => undefined, close: async () => undefined }, secret: Buffer.from('k2') });
      expect(Buffer.from(endoToolApprovalSecret()).toString('hex')).not.toBe(first);
    });
  });
});
