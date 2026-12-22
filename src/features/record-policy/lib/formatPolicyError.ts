import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';

/** English texts the API helpers throw when the server gave no reason. */
const CLIENT_FALLBACK_MESSAGE = /^(?:Request failed(?: \(\d+\))?\.?|Failed to .+ \(HTTP \d+\)\.)$/;

/** The server's own reason when it gave one, otherwise the translated sentence for the failed action. */
export const formatPolicyError = (
  error: unknown,
  t: (key: string) => string,
  fallbackKey: string,
): string => {
  const hasNoReason = error instanceof Error && CLIENT_FALLBACK_MESSAGE.test(error.message.trim());
  return formatDeleteErrorMessage(hasNoReason ? null : error, t, fallbackKey);
};
