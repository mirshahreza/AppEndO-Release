import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { EndoApprovalForm, EndoApprovalKind } from '../../../../shared/api/contracts/ai/agentTypes';

/**
 * #201 / #31 — user approval for risky EndO actions (risky run_command entries, mutating API
 * calls, writes after untrusted content).
 *
 * #31 Phase 1 — approval does not wait inside the run. Before a tool call runs, the tool loop asks
 * whether it needs the user (`EndoApprovalAsk`); the AI SDK then stops the loop with a signed
 * approval request (`experimental_toolApprovalSecret`, `endoToolApprovalSecret`), the run is saved
 * as `waiting_approval`, and the request becomes a record: a work item in the user's Personal Inbox
 * (the server plugs the store in at boot, `configureEndoApprovalRecords`). The panel card and the
 * Inbox decide the same work item; the Workflow Engine reports the decision back here
 * (`settleEndoApprovalFromRecord`), signed with the server's secret, and the server resumes the
 * run. On resume the AI SDK checks the tool call's signature before the approved call runs, and
 * only that call runs as approved (`runApprovedToolCall`).
 *
 * Only the user who started the run can decide. The model has no way to approve: nothing it can
 * call decides a record or marks a call as approved.
 */

export type { EndoApprovalForm, EndoApprovalKind };
export type EndoApprovalDecision = 'approved' | 'denied';

/** What a gated tool call shows the user, decided before the call runs. */
export type EndoApprovalAsk = {
  kind: EndoApprovalKind;
  /** Short, user-facing description of the action (command, operation id or tool name). */
  subject: string;
  /** Commands and tools: what runs, as text. API calls show `form` instead. */
  detail?: string;
  /** #321 — translation key of the operation title shown above the subject. */
  titleKey?: string;
  /** #31 (decision 13) — a runtime API's own title by culture id; shown instead of `titleKey`. */
  titleTexts?: Record<string, string>;
  /**
   * #31 (decision 18) — an API call: the operation's input fields, pre-filled with the model's
   * arguments (secret values left out); the user may edit them, or fill in `missing` ones.
   */
  form?: EndoApprovalForm;
};

/** The text a record shows for an ask (the Inbox): the detail, or an API call's form values. */
export const approvalAskDetailText = (ask: EndoApprovalAsk): string | undefined => (
  ask.detail ?? (ask.form ? JSON.stringify(ask.form.values, null, 2) : undefined)
);

/** What a record carries, and what its signature covers. */
export type EndoApprovalRecordFields = {
  approvalId: string;
  userId: number;
  kind: EndoApprovalKind;
  subject: string;
  /** SHA-256 of the detail text (the detail itself may be long). */
  detailHash: string;
};

export type EndoApprovalRecordInput = EndoApprovalRecordFields & {
  detail?: string;
  /** #31 (decision 18) — the API call's form, kept on the record. */
  form?: EndoApprovalForm;
  signature: string;
  runId?: string;
  chatSessionId?: number;
};

/** The Inbox side of an approval; implemented with a Workflow Engine work item. */
export type EndoApprovalRecordStore = {
  /** Opens the record and returns its id. */
  open: (record: EndoApprovalRecordInput) => Promise<string>;
  /**
   * The run owner decided in the chat: completes the record as that user. `output` is kept with
   * the decision (#31 decision 18: the arguments the user edited, secrets redacted).
   */
  decide: (recordId: string, userId: number, decision: EndoApprovalDecision, output?: Record<string, unknown>) => Promise<void>;
  /** The run stopped or ended: closes the record undecided. */
  close: (recordId: string) => Promise<void>;
};

/** A signed record was decided; the server saves the decision and resumes the run. */
export type EndoApprovalSettledListener = (settled: {
  approvalId: string;
  userId: number;
  decision: EndoApprovalDecision;
}) => Promise<void>;

let recordStore: EndoApprovalRecordStore | null = null;
let settledListener: EndoApprovalSettledListener | null = null;
let signingKey: Buffer = Buffer.from(randomUUID());

export const configureEndoApprovalRecords = (config: {
  store: EndoApprovalRecordStore;
  secret: Buffer;
  onSettled?: EndoApprovalSettledListener;
} | null): void => {
  recordStore = config?.store ?? null;
  settledListener = config?.onSettled ?? null;
  if (config) signingKey = config.secret;
};

export const hashApprovalDetail = (detail: string | undefined): string => (
  createHash('sha256').update(detail ?? '').digest('hex')
);

export const signEndoApproval = (fields: EndoApprovalRecordFields): string => (
  createHmac('sha256', signingKey)
    .update(JSON.stringify([fields.approvalId, fields.userId, fields.kind, fields.subject, fields.detailHash]))
    .digest('base64url')
);

/** The AI SDK's tool approval secret: signs each approval request against its tool call. */
export const endoToolApprovalSecret = (): Uint8Array => (
  createHmac('sha256', signingKey).update('ai-sdk-tool-approval-v1').digest()
);

const signatureMatches = (fields: EndoApprovalRecordFields, signature: string): boolean => {
  const expected = Buffer.from(signEndoApproval(fields));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
};

/**
 * Opens the Inbox record of one approval request. Returns its id, or undefined when no record
 * store is plugged in (tests). A record that cannot be opened is an error: the run then fails
 * instead of waiting for a decision nobody can give.
 */
export const openEndoApprovalRecord = async (request: {
  approvalId: string;
  userId: number;
  ask: EndoApprovalAsk;
  runId?: string;
  chatSessionId?: number;
}): Promise<string | undefined> => {
  if (!recordStore) return undefined;
  const detail = approvalAskDetailText(request.ask);
  const fields: EndoApprovalRecordFields = {
    approvalId: request.approvalId,
    userId: request.userId,
    kind: request.ask.kind,
    subject: request.ask.subject,
    detailHash: hashApprovalDetail(detail),
  };
  return recordStore.open({
    ...fields,
    ...(detail ? { detail } : {}),
    ...(request.ask.form ? { form: request.ask.form } : {}),
    signature: signEndoApproval(fields),
    ...(request.runId ? { runId: request.runId } : {}),
    ...(request.chatSessionId ? { chatSessionId: request.chatSessionId } : {}),
  });
};

/** The chat card's decision, for the run owner; the Workflow Engine reports it back. */
export const decideEndoApprovalRecord = async (
  recordId: string,
  userId: number,
  decision: EndoApprovalDecision,
  output?: Record<string, unknown>,
): Promise<void> => {
  if (!recordStore) throw new Error('No approval record store.');
  await recordStore.decide(recordId, userId, decision, output);
};

export const closeEndoApprovalRecord = async (recordId: string): Promise<void> => {
  await recordStore?.close(recordId);
};

export type EndoApprovalSettleResult = 'resolved' | 'bad_signature';

/**
 * #31 — the record was decided (chat card or Inbox). A record whose signature does not match was
 * not issued here and decides nothing; a signed one goes to the server, which resumes the run.
 */
export const settleEndoApprovalFromRecord = async (
  record: EndoApprovalRecordFields & { signature: string },
  decision: EndoApprovalDecision,
): Promise<EndoApprovalSettleResult> => {
  if (!signatureMatches(record, record.signature)) return 'bad_signature';
  await settledListener?.({ approvalId: record.approvalId, userId: record.userId, decision });
  return 'resolved';
};

const approvedCallStorage = new AsyncLocalStorage<{ toolCallId: string }>();

/**
 * Runs one tool call the user approved, after the AI SDK checked its signature. Gates that need
 * approval let only this call through; nothing the model sends can set it.
 */
export const runApprovedToolCall = <T>(toolCallId: string, fn: () => Promise<T>): Promise<T> => (
  approvedCallStorage.run({ toolCallId }, fn)
);

export const isApprovedToolCall = (): boolean => approvedCallStorage.getStore() !== undefined;

/** The refusal a gate returns for a call that needs approval and was not approved. */
export const APPROVAL_REQUIRED_SUMMARY = 'This step needs the user\'s approval, which it does not have. Nothing was changed. Call it again to ask the user.';
