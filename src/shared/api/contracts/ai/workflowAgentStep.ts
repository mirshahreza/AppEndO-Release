import { z } from 'zod';
import { DELEGATED_GRANT_MAX_OPERATIONS, grantPreApprovalSchema, type GrantOperationView } from './delegatedGrant';

/** #203 — `ai.agent-step`: a workflow gives work to the assistant in the name of one user. */

export const WORKFLOW_AGENT_STEP_ACTION_KEY = 'ai.agent-step';
/** The user is asked for this long; no answer is a no. */
export const WORKFLOW_STEP_PERMISSION_HOURS = 72;
export const WORKFLOW_STEP_KEEP_DAYS = 90;

/** Input of the action, after its expressions are evaluated. `data` is what the workflow knows; the run treats it as data. */
export const workflowAgentStepInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  instructions: z.string().trim().min(1).max(8_000),
  data: z.unknown().optional(),
  /** By operation id: `{}`, or the `fixed` and `free` values that let a write run without asking. */
  operations: z.record(z.string().trim().min(1).max(200), z.union([grantPreApprovalSchema, z.null()]))
    .refine((value) => Object.keys(value).length <= DELEGATED_GRANT_MAX_OPERATIONS && Object.keys(value).length > 0, {
      message: `operations must name 1 to ${DELEGATED_GRANT_MAX_OPERATIONS} operations.`,
    }),
  /** Whose name the work is done in; the user who started the workflow when left out. */
  userId: z.coerce.number().int().positive().nullish(),
  skillId: z.string().trim().min(1).max(200).nullish(),
  /** The assistant ends with exactly one of these, for the workflow to branch on. */
  outcomes: z.array(z.string().trim().min(1).max(64)).min(2).max(10).nullish(),
  portal: z.string().trim().min(1).max(100).nullish(),
  timeZone: z.string().trim().min(1).max(64).nullish(),
  modelId: z.string().trim().min(1).max(200).nullish(),
}).strict();
export type WorkflowAgentStepInput = z.infer<typeof workflowAgentStepInputSchema>;

export type WorkflowAgentStepStatus =
  | 'waiting_permission' | 'pending' | 'running' | 'waiting_approval'
  | 'completed' | 'failed' | 'denied' | 'stopped' | 'cancelled';

/** A workflow asks the user for their permission: what the user sees before they answer. */
export type WorkflowStepRequest = {
  id: string;
  workflowName: string;
  title: string;
  instructions: string;
  operations: GrantOperationView[];
  /** How long the permission lasts; later runs of the same step do not ask again until then. */
  days: number;
  createdAt: string;
};
