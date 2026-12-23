import { z } from 'zod';

/**
 * #203 — the emergency stop: an admin keeps the assistant from starting or going on, for everyone,
 * for one package or for one user, until the stop is lifted.
 */
export const AGENT_STOP_SCOPES = ['all', 'package', 'user'] as const;
export type AgentStopScope = typeof AGENT_STOP_SCOPES[number];

export const AGENT_STOP_REASON_MAX_CHARS = 500;

/** Error code of a request refused because of a stop. */
export const AGENT_STOPPED_CODE = 'assistant_stopped';

export const agentStopInputSchema = z.object({
  scope: z.enum(AGENT_STOP_SCOPES),
  /** The package id or the user id; left out for `all`. */
  targetKey: z.string().trim().max(200).optional(),
  reason: z.string().trim().max(AGENT_STOP_REASON_MAX_CHARS).optional(),
}).strict().refine((input) => input.scope === 'all' || Boolean(input.targetKey), { path: ['targetKey'], message: 'is required' });

export type AgentStopInput = z.infer<typeof agentStopInputSchema>;

export type AgentStop = {
  id: string;
  scope: AgentStopScope;
  targetKey: string;
  /** The user's name; null for the other scopes and for a user who is gone. */
  targetLabel: string | null;
  reason: string | null;
  createdByLabel: string | null;
  createdAt: string;
};

export type AgentStopList = {
  items: AgentStop[];
  /** Packages that bring something the assistant uses. */
  packages: string[];
};
