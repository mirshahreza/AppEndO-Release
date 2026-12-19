import { buildAiChatLaunchDescriptorForEntity } from '../../../shared/api/contracts/ai/caclLaunchCulture';

export const FEEDBACK_ASK_APPENDO_SOURCE = 'feedback-inbox';

/**
 * The CACL launch descriptor for one Feedback ticket (#443): only the type and id go to the
 * server; the title and the editable prompt come from culture keys.
 */
export const buildFeedbackAskAppendoLaunch = (
  ticketId: string | number,
  t: (key: string) => string,
) => {
  const entityId = Number(ticketId);
  if (!Number.isInteger(entityId) || entityId <= 0) return null;
  return buildAiChatLaunchDescriptorForEntity('feedback', entityId, FEEDBACK_ASK_APPENDO_SOURCE, t);
};
