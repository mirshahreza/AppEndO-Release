export type AuthUser = {
  id: number;
  email: string;
  role: string;
  roles: string[];
  /** #437 — carried in the access and refresh tokens; the server then allows only a password change. */
  mustChangePassword?: boolean;
};

/** #327 — what a session token says beyond the user. */
export type SessionClaims = {
  actor?: LoginAsActor;
  /** When the person last proved who they are, in seconds since 1970. A login-as session has none. */
  authTime?: number;
  tokenVersion: number;
};

/** #327 — who signed in as the user, and when that session ends for good (seconds since 1970). */
export type LoginAsActor = { userId: number; sessionEndsAt: number };

export type AuthAuditEvent =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_AS'
  | 'LOGIN_FAILED'
  | 'LOGIN_BLOCKED'
  | 'LOGIN_RATE_LIMITED'
  | 'REFRESH_SUCCESS'
  | 'REFRESH_FAILED'
  | 'REFRESH_REUSE_DETECTED'
  | 'LOGOUT'
  | 'CHANGE_PASSWORD'
  | 'CHANGE_EMAIL'
  | 'SESSION_REVOKE'
  | 'SESSION_REVOKE_ALL'
  | 'DELETE_ACCOUNT'
  | 'REGISTER_SUCCESS'
  | 'REGISTER_FAILED'
  | 'FORGOT_PASSWORD'
  | 'RESET_PASSWORD'
  | 'OTP_SENT'
  | 'OTP_VERIFIED'
  | 'OTP_FAILED'
  | 'EMAIL_VERIFIED'
  | 'OAUTH_LOGIN_SUCCESS'
  | 'OAUTH_LOGIN_FAILED'
  | 'OAUTH_LINK_DENIED'
  | 'TOTP_ENABLED'
  | 'TOTP_DISABLED'
  | 'TOTP_RESET'
  | 'RECOVERY_CODES_RENEWED'
  | 'REAUTH'
  | 'IMPERSONATE_START'
  | 'IMPERSONATE_END';

export type SessionCookies = {
  accessToken: string;
  refreshToken: string;
};
