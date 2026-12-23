import { z } from 'zod';

/** #203 — an outside program that connects over MCP with its own key and works as one user. */

/** Starts every key, so a leaked one is recognized. */
export const MCP_CLIENT_KEY_PREFIX = 'apnd_mcp_';
export const MCP_CLIENT_DEFAULT_DAYS = 90;
export const MCP_CLIENT_MAX_DAYS = 365;
/** Keys of one user that count at the same time. */
export const MCP_CLIENT_MAX_ACTIVE = 10;
export const MCP_CLIENT_NAME_MAX = 100;

/** `read`: only reads. `write`: also changes, without asking. What needs the user there is never open. */
export const MCP_CLIENT_ACCESS = ['read', 'write'] as const;
export type McpClientAccess = typeof MCP_CLIENT_ACCESS[number];

/** Whose programs may connect: ADMIN and DEVELOPER users, or every user. */
export const MCP_WHO_MAY_CONNECT = ['developers', 'everyone'] as const;
export type McpWhoMayConnect = typeof MCP_WHO_MAY_CONNECT[number];

export type McpClientStatus = 'active' | 'expired' | 'revoked';

/** A key as its owner sees it; the secret itself is shown once, when it is made. */
export type MyMcpClient = {
  id: string;
  name: string;
  /** The last characters of the key. */
  keyHint: string;
  access: McpClientAccess;
  status: McpClientStatus;
  expiresAt: string;
  lastUsedAt: string | null;
  createdAt: string;
};

export type AdminMcpClient = MyMcpClient & {
  ownerUserId: number;
  /** The owner's user name. */
  ownerLabel: string | null;
};

export type MyMcpClientsResponse = {
  items: MyMcpClient[];
  totalCount: number;
  /** Whether programs of this user may connect now (the admin's setting). */
  mayConnect: boolean;
};

/** Body of `POST /api/ai/my-mcp-clients`. */
export const createMcpClientInputSchema = z.object({
  name: z.string().trim().min(1).max(MCP_CLIENT_NAME_MAX),
  access: z.enum(MCP_CLIENT_ACCESS).default('read'),
  days: z.number().int().min(1).max(MCP_CLIENT_MAX_DAYS).default(MCP_CLIENT_DEFAULT_DAYS),
}).strict();
export type CreateMcpClientInput = z.input<typeof createMcpClientInputSchema>;

export const MCP_CLIENT_REFUSALS = [
  'host_disabled', 'unknown_key', 'revoked', 'expired', 'user_inactive', 'password_change_required', 'not_allowed',
] as const;
export type McpClientRefusal = typeof MCP_CLIENT_REFUSALS[number];
