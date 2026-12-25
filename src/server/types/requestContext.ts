export type RequestDbContext = {
  headers: Record<string, unknown>;
  query: Record<string, unknown>;
  body: unknown;
};

export type AuthAuditContext = {
  ipAddress?: string | null;
  userAgent?: string | null;
  /** #327 — the person behind a login-as session; written to every audit entry of that session. */
  actorUserId?: number;
};

export type ActorContext = {
  userId: number;
  email?: string;
  role?: string;
  isAdmin: boolean;
};
