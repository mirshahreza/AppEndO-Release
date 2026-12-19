import type { PersonalInboxItem } from '../../../shared/api/contracts/personal-inbox/types';
import { Op } from 'sequelize';
import { countRowsBy } from '../../db/controlPlaneTableModel';
import { getWorkItemAttachmentModel } from '../../domain/workflow/workflowSequelizeModels';
import { feedbackRepository } from '../../domain/feedback/feedbackRepository';

const countByWorkItemId = async (workItemIds: number[]): Promise<Map<number, number>> => {
  if (workItemIds.length === 0) {
    return new Map();
  }
  const counts = await countRowsBy(getWorkItemAttachmentModel(), 'workItemId', {
    workItemId: { [Op.in]: workItemIds.map(String) },
  });
  return new Map([...counts].map(([workItemId, count]) => [Number(workItemId), count]));
};

const countByFeedbackId = async (feedbackIds: number[]): Promise<Map<number, number>> => {
  if (feedbackIds.length === 0) {
    return new Map();
  }
  return feedbackRepository.countAttachmentsByFeedbackIds(feedbackIds.map((id) => BigInt(id)));
};

export async function enrichPersonalInboxAttachmentCounts(
  items: PersonalInboxItem[],
): Promise<PersonalInboxItem[]> {
  if (items.length === 0) {
    return items;
  }

  const workItemIds: number[] = [];
  const feedbackIds: number[] = [];
  for (const item of items) {
    if (item.ref.type === 'work_item') {
      workItemIds.push(item.ref.id);
    } else if (item.ref.type === 'feedback') {
      feedbackIds.push(item.ref.id);
    }
  }

  const [workItemCounts, feedbackCounts] = await Promise.all([
    countByWorkItemId(workItemIds),
    countByFeedbackId(feedbackIds),
  ]);

  return items.map((item) => {
    let attachmentCount = 0;
    if (item.ref.type === 'work_item') {
      attachmentCount = workItemCounts.get(item.ref.id) ?? 0;
    } else if (item.ref.type === 'feedback') {
      attachmentCount = feedbackCounts.get(item.ref.id) ?? 0;
    }
    return { ...item, attachmentCount };
  });
}
