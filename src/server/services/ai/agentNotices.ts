import { serverText } from '../../../core/culture/serverText';
import { workReasonTextKey } from '../../../shared/api/contracts/ai/workReason';
import { userCultureContext } from '../culture/userCulture.service';

/**
 * #203 — the platform's own words in a notification about work left to the assistant. No page is
 * open then, so they are in the language of the culture the user last used (`userCulture.service.ts`).
 */
export const agentNotice = async (userId: number, key: string, params?: Record<string, string | number>): Promise<string> => (
  serverText(`endo.notice.${key}`, (await userCultureContext(userId)).language, params)
);

/** Why work waits, stopped or did not run; null for a code without a text. */
export const workReasonText = async (userId: number, code: string): Promise<string | null> => {
  const key = workReasonTextKey(code);
  return key ? serverText(key, (await userCultureContext(userId)).language) : null;
};
