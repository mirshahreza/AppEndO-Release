import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';

/** A message a validator returns: the caller translates it, so lib code stays free of visible text. */
export type DialogMessage = {
  key: string;
  params?: Record<string, string>;
};

export const formatDialogMessage = (
  t: (key: string) => string,
  message: DialogMessage,
): string => interpolateOperationsTemplate(t(message.key), message.params ?? {});

/** Keeps technical values in order inside a right-to-left sentence (Unicode left-to-right isolate). */
export const isolateParams = (message: DialogMessage): DialogMessage => ({
  ...message,
  params: Object.fromEntries(
    Object.entries(message.params ?? {}).map(([name, value]) => [name, `\u2066${value}\u2069`]),
  ),
});

/** English texts the API helpers throw when the server gave no reason. They say nothing to an operator. */
const CLIENT_FALLBACK_MESSAGE = /^(?:Request failed(?: \(\d+\))?\.?|Failed to .+ \(HTTP \d+\)\.)$/;
const HTTP_STATUS_TEXT = /^(?:Bad Request|Unauthorized|Forbidden|Not Found|Conflict|Payload Too Large|Unprocessable (?:Entity|Content)|Too Many Requests|Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout)$/;

/** The server's own reason when it gave one, otherwise the translated sentence for the failed action. */
export const formatActionError = (
  error: unknown,
  t: (key: string) => string,
  fallbackKey?: string,
): string => {
  const message = error instanceof Error ? error.message.trim() : '';
  const hasNoReason = CLIENT_FALLBACK_MESSAGE.test(message) || HTTP_STATUS_TEXT.test(message);
  return formatDeleteErrorMessage(hasNoReason ? null : error, t, fallbackKey);
};
