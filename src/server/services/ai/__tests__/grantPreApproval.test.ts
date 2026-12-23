import { describe, expect, it, vi } from 'vitest';
import type { DelegatedGrantOperation, GrantPreApproval } from '../../../../shared/api/contracts/ai/delegatedGrant';
import { runWithRunAttribution } from '../../../../core/ai/agent/runAttribution';
import { runApprovedToolCall } from '../../../../core/ai/tools/native/endoApprovalBroker';
import { createOperationExecutor, type OperationExecutorDeps } from '../../api-catalog/operationExecutor';
import { operationContract, operationContractHash } from '../../api-catalog/operationContract';
import { OperationRegistry, type OperationDefinition } from '../../api-catalog/operationRegistry';
import { applyPreApproval, preApprovalProblem } from '../grantPreApproval';

/** #243 — writes allowed ahead of time: the user's values hold, whatever the run has read. */

const send: OperationDefinition = {
  id: 'pre-demo.messages.send',
  catalogId: 'pre-demo',
  routes: [{ method: 'POST', path: '/api/pre-demo/messages' }],
  summary: 's', purpose: 'p', titleKey: 't', examplesKey: 'e',
  input: {
    type: 'object',
    properties: {
      to: { type: 'string', description: 'Recipient.' },
      text: { type: 'string', description: 'Text.' },
      copies: { type: 'integer', description: 'Copies.' },
      apiKey: { type: 'string', description: 'Key.' },
    },
    required: ['to', 'text'],
    additionalProperties: false,
  },
  risk: 'write',
};
const pre: GrantPreApproval = { fixed: { to: 'sara' }, free: { text: 20 } };
const allowed: DelegatedGrantOperation = {
  operationId: send.id, contract: operationContract(send), contractHash: operationContractHash(send), mode: 'pre_approved', preApproval: pre,
};

describe('a pre-approval', () => {
  it('needs every required field fixed or free, free fields of text, and no secret', () => {
    expect(preApprovalProblem(send, 'write', pre)).toBeNull();
    expect(preApprovalProblem(send, 'read', pre)).toContain('only a write');
    expect(preApprovalProblem(send, 'write', { fixed: {}, free: { text: 20 } })).toContain('"to" is required');
    expect(preApprovalProblem(send, 'write', { fixed: { to: 'sara' }, free: { text: 20, copies: 2 } })).toContain('not free text');
    expect(preApprovalProblem(send, 'write', { fixed: { to: 'sara', apiKey: 'x' }, free: { text: 20 } })).toContain('secret');
    expect(preApprovalProblem(send, 'write', { fixed: { to: 'sara', text: 'a' }, free: { text: 20 } })).toContain('both');
    expect(preApprovalProblem(send, 'write', { fixed: { to: 'sara', copies: 'many' }, free: { text: 20 } })).toBeTruthy();
    expect(preApprovalProblem(send, 'write', { fixed: { to: 'sara', other: 1 }, free: { text: 20 } })).toContain('no input');
  });

  it('puts the fixed values in, and does not cover anything beyond it', () => {
    expect(applyPreApproval(allowed, { text: 'hi' })).toEqual({ to: 'sara', text: 'hi' });
    expect(applyPreApproval(allowed, { to: 'sara', text: 'hi' })).toEqual({ to: 'sara', text: 'hi' });
    expect(applyPreApproval(allowed, { to: 'mallory', text: 'hi' })).toBeNull();
    expect(applyPreApproval(allowed, { text: 'hi', copies: 2 })).toBeNull();
    expect(applyPreApproval(allowed, { text: 'x'.repeat(21) })).toBeNull();
    expect(applyPreApproval({ ...allowed, mode: 'ask' }, { text: 'hi' })).toBeNull();
  });
});

describe('a pre-approved write in a run', () => {
  const caller = { principal: { isAdmin: false, roles: [] }, actorUserId: 7 };
  const setup = (left: () => boolean) => {
    const registry = new OperationRegistry();
    registry.register([send]);
    const deps: OperationExecutorDeps = {
      registry,
      loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set(['pre-demo']) }),
      loadOverrides: async () => new Map(),
      canAccessRoute: async () => true,
      resolveIdentity: () => null,
      openGrant: async () => ({
        grant: { id: 'g', operations: [allowed], maxRisk: 'write' },
        principal: caller.principal,
        identity: () => ({ accessToken: 't', clientIp: null, userId: '7' }),
      }) as never,
      unaskedWrites: vi.fn(async () => left()),
      dispatch: vi.fn(async () => ({ statusCode: 200, body: {} })),
      writeCallLog: vi.fn(async () => undefined),
    };
    const executor = createOperationExecutor(deps);
    const under = <T>(fn: () => Promise<T>) => runWithRunAttribution({ runId: 'r', grantId: 'g' }, fn);
    return {
      deps,
      ask: (args: object) => under(() => executor.approvalAsk(send.id, args, caller)),
      run: (args: object) => under(() => executor.run(send.id, args, caller)),
      runApproved: (args: object) => under(() => runApprovedToolCall('c', () => executor.run(send.id, args, caller))),
    };
  };

  it('runs without asking, with the user\'s recipient, and is logged as such', async () => {
    const { deps, ask, run } = setup(() => true);
    expect(await ask({ text: 'hi' })).toBeNull();
    expect(await run({ text: 'hi' })).toMatchObject({ ok: true });
    expect(vi.mocked(deps.dispatch).mock.calls[0]![1]).toMatchObject({ body: { to: 'sara', text: 'hi' } });
    expect(deps.writeCallLog).toHaveBeenCalledWith(expect.objectContaining({ approval: 'pre_approved', outcome: 'ok' }));
  });

  it('asks for another recipient, and never sends to it unasked', async () => {
    const { deps, ask, run } = setup(() => true);
    expect(await ask({ to: 'mallory', text: 'hi' })).toMatchObject({ kind: 'api', form: { values: { to: 'mallory' } } });
    expect(await run({ to: 'mallory', text: 'hi' })).toMatchObject({ error: 'approval_required' });
    expect(deps.dispatch).not.toHaveBeenCalled();
  });

  it('asks once the run has used its unasked writes, and then runs as approved', async () => {
    const { deps, ask, run, runApproved } = setup(() => false);
    expect(await ask({ text: 'hi' })).toMatchObject({ form: { values: { to: 'sara', text: 'hi' } } });
    expect(await run({ text: 'hi' })).toMatchObject({ error: 'approval_required' });
    expect(await runApproved({ text: 'hi' })).toMatchObject({ ok: true });
    expect(vi.mocked(deps.dispatch).mock.calls[0]![1]).toMatchObject({ body: { to: 'sara', text: 'hi' } });
  });
});
