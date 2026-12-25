/** Shortest new password (#327, L9). The server decides; the screens use these for their hints. */
export const PASSWORD_MIN_LENGTH = 8;
/** For users who hold ADMIN or DEVELOPER. */
export const PRIVILEGED_PASSWORD_MIN_LENGTH = 12;

const PRIVILEGED_ROLES: ReadonlySet<string> = new Set(['ADMIN', 'DEVELOPER']);

export const passwordMinLengthFor = (roles: readonly string[]): number => (
  roles.some((role) => PRIVILEGED_ROLES.has(String(role).trim().toUpperCase()))
    ? PRIVILEGED_PASSWORD_MIN_LENGTH
    : PASSWORD_MIN_LENGTH
);

/** Counted as the server counts: one emoji is one character. */
export const isPasswordLongEnough = (password: string, minLength: number): boolean => [...password].length >= minLength;
