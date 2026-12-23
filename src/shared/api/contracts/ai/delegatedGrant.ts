import { z } from 'zod';
import type { OperationContract } from '../api-catalog/types';
import { scheduleSchema, type Schedule } from './scheduledAction';

/** #243 — a user's permission for a background agent run to act for them. */

export const DELEGATED_GRANT_SUBJECT_KINDS = ['agent_task', 'scheduled_action', 'workflow_step'] as const;
export type DelegatedGrantSubjectKind = typeof DELEGATED_GRANT_SUBJECT_KINDS[number];

/** `sensitive` is never delegated: those operations need the user there. */
export type DelegatedGrantRisk = 'read' | 'write';

export const DELEGATED_GRANT_DEFAULT_DAYS = 30;
export const DELEGATED_GRANT_MAX_DAYS = 90;
export const DELEGATED_GRANT_MAX_OPERATIONS = 20;
/** A grant for one background task: the task runs once, so it does not need the default. */
export const AGENT_TASK_GRANT_DAYS = 7;
/** The end of a grant for one later time: this many days after it, so a late or repeated try still runs. */
export const SCHEDULED_ONCE_GRANT_EXTRA_DAYS = 7;
/** The reminder to renew comes this many days before the end. */
export const DELEGATED_GRANT_REMIND_DAYS = 7;
/** Writes one run may do without asking; the next one asks the user. */
export const DELEGATED_GRANT_MAX_UNASKED_WRITES = 10;
export const DELEGATED_GRANT_FREE_TEXT_MAX = 4_000;
/** A background run waits this long for an approval; no answer is a no. */
export const BACKGROUND_APPROVAL_DEADLINE_HOURS = 72;

/**
 * A write the user allowed ahead of time: `fixed` holds the values the user confirmed, set by the
 * server; `free` names the text fields the assistant writes, each with its longest length.
 */
export const grantPreApprovalSchema = z.object({
  fixed: z.record(z.string(), z.union([z.string().max(DELEGATED_GRANT_FREE_TEXT_MAX), z.number(), z.boolean()])).default({}),
  free: z.record(z.string(), z.number().int().min(1).max(DELEGATED_GRANT_FREE_TEXT_MAX)).default({}),
}).strict();
export type GrantPreApproval = z.infer<typeof grantPreApprovalSchema>;

/** One operation of a grant, with the contract it was allowed at: a breaking change stops it. */
export type DelegatedGrantOperation = {
  operationId: string;
  contract: OperationContract;
  contractHash: string;
  /** `ask`: a write asks the user each time. `pre_approved`: it runs without asking within `preApproval`. */
  mode: 'ask' | 'pre_approved';
  preApproval?: GrantPreApproval;
};

export type DelegatedGrantStatus = 'active' | 'expired' | 'revoked';

export type DelegatedGrant = {
  id: string;
  ownerUserId: number;
  subjectKind: DelegatedGrantSubjectKind;
  subjectId: string;
  title: string;
  agentKey: string | null;
  skillId: string | null;
  skillVersion: number | null;
  operations: DelegatedGrantOperation[];
  maxRisk: DelegatedGrantRisk;
  createdVia: 'chat' | 'ui';
  status: DelegatedGrantStatus;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export const DELEGATED_GRANT_REFUSALS = [
  'not_found', 'revoked', 'expired', 'other_owner', 'other_subject', 'user_inactive', 'password_change_required',
  'not_in_grant', 'risk_above_grant', 'not_grantable', 'breaking_change',
] as const;
export type DelegatedGrantRefusal = typeof DELEGATED_GRANT_REFUSALS[number];

/** One operation on the proposal card and in the user's list. */
export type GrantOperationView = {
  operationId: string;
  titleKey?: string;
  /** A runtime API's own title by culture id; used instead of `titleKey`. */
  titleTexts?: Record<string, string>;
  risk: DelegatedGrantRisk;
  preApproval?: GrantPreApproval;
};

/** What the assistant proposes. It gives nothing: the user starts the task from the card. */
export type GrantProposal = {
  /** Becomes the task id, so one card starts one task. */
  proposalId: string;
  title: string;
  instructions: string;
  skillId?: string;
  operations: GrantOperationView[];
  days: number;
  /** #203 — when it runs; missing: once, now. `nextRuns` are its next times, for the card. */
  schedule?: Schedule;
  nextRuns?: string[];
};

/** Body of `POST /api/ai/my-grants`: the proposal as the user saw and confirmed it. */
export const startGrantedTaskInputSchema = z.object({
  proposalId: z.uuid(),
  title: z.string().trim().min(1).max(200),
  instructions: z.string().trim().min(1).max(8_000),
  skillId: z.string().trim().min(1).max(200).optional(),
  operations: z.array(z.object({
    operationId: z.string().trim().min(1).max(200),
    preApproval: grantPreApprovalSchema.optional(),
  }).strict()).min(1).max(DELEGATED_GRANT_MAX_OPERATIONS),
  sessionId: z.number().int().positive().optional(),
  modelId: z.string().trim().min(1).max(200).optional(),
  schedule: scheduleSchema.optional(),
}).strict();
export type StartGrantedTaskInput = z.infer<typeof startGrantedTaskInputSchema>;

/** A grant as its owner sees it. */
export type MyGrant = Omit<DelegatedGrant, 'ownerUserId' | 'operations'> & {
  operations: GrantOperationView[];
  /** An operation changed since the user allowed it: the work waits until they renew. */
  hasChanged?: true;
};

/** A grant as an admin sees it: never what it is for or the values it holds. */
export type AdminGrant = Pick<DelegatedGrant, 'id' | 'ownerUserId' | 'subjectKind' | 'maxRisk' | 'status' | 'expiresAt' | 'lastUsedAt' | 'revokedAt' | 'createdAt'> & {
  /** The owner's user name. */
  ownerLabel: string | null;
  operationCount: number;
};
