import { describe, expect, it } from 'vitest';
import {
  detectProposalConfirmIntent,
  findPendingVibeProposal,
  getProposalConfirmLabel,
  getProposalPanelTitle,
} from '../vibeProposalUi';
import type { ChangeSet } from '../../api/contracts/ai/agentTypes';

describe('vibeProposalUi', () => {
  it('detects short confirm phrases', () => {
    expect(detectProposalConfirmIntent('confirm')).toBe(true);
    expect(detectProposalConfirmIntent('apply')).toBe(true);
    expect(detectProposalConfirmIntent('create a new server function')).toBe(false);
  });

  it('finds latest unapplied assistant proposal', () => {
    const messages = [
      { role: 'user', content: 'build fn' },
      {
        role: 'assistant',
        vibeProposal: { proposalId: 'p1', changeSets: [] as ChangeSet[] },
      },
      { role: 'user', content: 'ok' },
      {
        role: 'assistant',
        vibeProposal: { proposalId: 'p2', changeSets: [] as ChangeSet[] },
        vibeApplied: true,
      },
    ];
    expect(findPendingVibeProposal(messages)?.proposal.proposalId).toBe('p1');
  });

  it('labels create vs apply by change set kind', () => {
    const fnChangeSet: ChangeSet = {
      id: 'cs-1',
      kind: 'function_source_patch',
      title: 'Server function: Ping',
      functionId: 'custom.ping',
      patch: { source: 'export {}' },
    };
    expect(getProposalConfirmLabel([fnChangeSet])).toBe('Create function');
    expect(getProposalConfirmLabel([fnChangeSet], { applied: true })).toBe('Created');
  });

  it('labels an edit of an existing server function as an update (MQA-5)', () => {
    const editChangeSet: ChangeSet = {
      id: 'cs-2',
      kind: 'function_source_patch',
      title: 'Server function: greet',
      functionId: 'wf4qa.greet',
      patch: { source: 'export {}', operation: 'update', baseFunctionId: 'wf4qa.greet' },
    };
    expect(getProposalPanelTitle([editChangeSet])).toBe('Edit server function');
    expect(getProposalConfirmLabel([editChangeSet])).toBe('Update function');
    expect(getProposalConfirmLabel([editChangeSet], { busy: true })).toBe('Updating…');
    expect(getProposalConfirmLabel([editChangeSet], { applied: true })).toBe('Updated');

    const createChangeSet: ChangeSet = { ...editChangeSet, patch: { source: 'export {}', operation: 'create' } };
    expect(getProposalPanelTitle([createChangeSet])).toBe('New server function');
    expect(getProposalConfirmLabel([createChangeSet], { busy: true })).toBe('Creating…');
  });

  it('keeps the applied label while busy (MQA-5: a second apply reset the first card)', () => {
    const fnChangeSet: ChangeSet = {
      id: 'cs-3',
      kind: 'function_source_patch',
      title: 'Server function: Ping',
      functionId: 'custom.ping',
      patch: { source: 'export {}' },
    };
    expect(getProposalConfirmLabel([fnChangeSet], { applied: true, busy: true })).toBe('Created');
  });
});
