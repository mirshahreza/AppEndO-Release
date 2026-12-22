import { FeedbackApiError } from '../../../shared/feedback/feedbackApi';
import { SessionExpiredError } from '../../../shared/api/authSession';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';

/** The server explains a refused request in English only; these codes need their own next step. */
const MESSAGE_KEY_BY_CODE: Record<string, string> = {
  FEEDBACK_ATTACHMENT_SIZE: 'feedback.submit.fileTooLarge',
  FEEDBACK_ATTACHMENT_TYPE: 'feedback.submit.fileTypeNotAllowed',
};

/** Translated text for a failed feedback request. */
export const feedbackErrorMessage = (
  error: unknown,
  t: (key: string) => string,
  fallbackKey: string,
): string => {
  if (error instanceof SessionExpiredError) return t('confirmDelete.sessionExpired');
  if (error instanceof FeedbackApiError) return t(MESSAGE_KEY_BY_CODE[error.code] ?? fallbackKey);
  return formatDeleteErrorMessage(error, t, fallbackKey);
};
