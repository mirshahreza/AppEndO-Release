import { buildAiChatLaunchDescriptorForEntity } from '../../../shared/api/contracts/ai/caclLaunchCulture';

export const WORK_ITEM_ASK_APPENDO_SOURCE = 'personal-inbox-work-item';

/**
 * The CACL launch descriptor for one Work Item (#331): only the type and id go to the server,
 * which loads the item itself; the title and the editable prompt come from culture keys.
 */
export const buildWorkItemAskAppendoLaunch = (
  workItemId: number,
  t: (key: string) => string,
) => buildAiChatLaunchDescriptorForEntity('work-item', workItemId, WORK_ITEM_ASK_APPENDO_SOURCE, t);
