/** #327 — the 403 the shared API client answers with its sign-in dialog, then repeats the request once. */
export const REAUTH_REQUIRED_CODE = 'REAUTH_REQUIRED';
/** The 403 of a caller for whom no dialog can help: the assistant, an outside program, a login-as session. */
export const REAUTH_NOT_POSSIBLE_CODE = 'REAUTH_NOT_POSSIBLE';

export type SecondFactorStatus = {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
};

/** Given out once, when the setup starts. */
export type SecondFactorEnrolment = {
  secret: string;
  otpauthUri: string;
  expiresInSeconds: number;
};
