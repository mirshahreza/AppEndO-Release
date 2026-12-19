/**
 * SQL Server user-defined errors (`THROW 5xxxx, N'…', 1` or `RAISERROR` with a
 * number of 50000 or more) carry a message written for the caller, such as
 * "Member not found." System errors use lower numbers and must not reach users.
 */
const FIRST_USER_ERROR_NUMBER = 50000;

type SqlErrorLike = { number?: unknown; message?: unknown };

const readNumberedError = (error: unknown): SqlErrorLike | null => {
  if (!error || typeof error !== 'object') return null;
  const candidates = [
    error as SqlErrorLike,
    (error as { original?: SqlErrorLike }).original,
    (error as { parent?: SqlErrorLike }).parent,
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate.number === 'number') return candidate;
  }
  return null;
};

/** Returns the message of a SQL Server user-defined error, or null for any other error. */
export const readSqlServerUserErrorMessage = (error: unknown): string | null => {
  const numbered = readNumberedError(error);
  if (!numbered || (numbered.number as number) < FIRST_USER_ERROR_NUMBER) return null;
  const message = typeof numbered.message === 'string' ? numbered.message.trim() : '';
  return message || null;
};
