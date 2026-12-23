import { resolveRunCultureContext } from '../../../core/ai/agent/runCultureContext';
import { serverText } from '../../../core/culture/serverText';
import { workReasonTextKey } from '../../../shared/api/contracts/ai/workReason';

/**
 * #203 — the platform's own words in a notification about work left to the assistant. No page is
 * open then and the platform does not know which language its user reads, so they are in the
 * application's default culture, as the background run itself is.
 */
const language = (): string => resolveRunCultureContext().language;

export const agentNotice = (key: string, params?: Record<string, string | number>): Promise<string> => (
  serverText(`endo.notice.${key}`, language(), params)
);

/** Why work waits, stopped or did not run; null for a code without a text. */
export const workReasonText = async (code: string): Promise<string | null> => {
  const key = workReasonTextKey(code);
  return key ? serverText(key, language()) : null;
};
