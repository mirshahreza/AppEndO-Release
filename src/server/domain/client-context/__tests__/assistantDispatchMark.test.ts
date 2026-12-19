import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_DISPATCH_HEADER,
  readAssistantDispatchMark,
  signAssistantDispatchMark,
} from '../assistantDispatchMark';
import { collectClientContext } from '../collectClientContext';
import { recordEventRequestAls } from '../requestAls';

const requestWith = (value?: string) => ({ headers: value === undefined ? {} : { [ASSISTANT_DISPATCH_HEADER]: value } });

describe('#31 assistant dispatch mark', () => {
  it('reads back a mark this process signed', () => {
    const mark = signAssistantDispatchMark({ runId: 'run-9', chatSessionId: 7 });
    expect(readAssistantDispatchMark(requestWith(mark))).toEqual({ runId: 'run-9', chatSessionId: 7 });
  });

  it('ignores a missing, forged or altered mark', () => {
    expect(readAssistantDispatchMark(requestWith())).toBeNull();
    expect(readAssistantDispatchMark(requestWith('1'))).toBeNull();
    const forgedPayload = Buffer.from(JSON.stringify({ runId: 'fake' })).toString('base64url');
    expect(readAssistantDispatchMark(requestWith(`${forgedPayload}.not-a-signature`))).toBeNull();
    const [, signature] = signAssistantDispatchMark({ runId: 'run-9' }).split('.');
    expect(readAssistantDispatchMark(requestWith(`${forgedPayload}.${signature}`))).toBeNull();
  });

  it('puts "via the assistant", the run and the chat session in the observed client context', () => {
    const req = { headers: {}, body: {}, ip: '127.0.0.1', httpVersion: '1.1' };
    const observed = recordEventRequestAls.run(
      { req: req as never, agentRunId: 'run-9', agentChatSessionId: 7 },
      () => collectClientContext({ occurredAt: new Date(), isWrite: true }).observed,
    );
    expect(observed).toMatchObject({ via: 'assistant', agentRunId: 'run-9', chatSessionId: 7 });

    const plain = recordEventRequestAls.run(
      { req: req as never },
      () => collectClientContext({ occurredAt: new Date(), isWrite: true }).observed,
    );
    expect(plain.via).toBeUndefined();
  });
});
