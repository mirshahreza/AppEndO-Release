import { Op } from 'sequelize';
import { getBaseInfoModel } from '../../domain/base-info/baseInfoSequelizeModels';

/**
 * Expand Base Info subtree ids under `nodeId` (inclusive).
 * Uses parentId walks; HID prefix is an optimization when ids are hierarchical.
 */
export const expandSubtreeIds = async (nodeIds: readonly string[]): Promise<string[]> => {
  const roots = [...new Set(nodeIds.map((id) => id.trim()).filter(Boolean))];
  if (roots.length === 0) {
    return [];
  }

  const result = new Set<string>(roots);
  let frontier = [...roots];

  while (frontier.length > 0) {
    const children = await getBaseInfoModel().findAll({
      attributes: ['id'],
      where: { parentId: { [Op.in]: frontier } },
      raw: true,
    });
    const next: string[] = [];
    for (const child of children) {
      const childId = String(child.id);
      if (!result.has(childId)) {
        result.add(childId);
        next.push(childId);
      }
    }
    frontier = next;
  }

  return [...result];
};
