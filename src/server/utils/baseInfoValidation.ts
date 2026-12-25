import { Op } from 'sequelize';
import { getBaseInfoModel } from '../domain/base-info/baseInfoSequelizeModels';
import { HttpError } from '../errors/HttpError';

export const ensureBaseInfoCode = async (
  code: string | null,
  rootId: string,
  fieldName: string,
) => {
  if (!code) return;
  const row = await getBaseInfoModel().findOne({
    attributes: ['id'],
    where: {
      id: code,
      isActive: true,
      [Op.or]: [{ id: rootId }, { parentId: rootId }],
    },
    raw: true,
  });
  if (!row) {
    throw new HttpError(400, `${fieldName} is invalid.`);
  }
};

export const ensureBaseInfoRoot = async (rootId: string | null, fieldName: string) => {
  if (!rootId) {
    throw new Error(`${fieldName} is required.`);
  }

  const row = await getBaseInfoModel().findOne({
    attributes: ['id'],
    where: { id: rootId, isActive: true },
    raw: true,
  });
  if (!row) {
    throw new Error(`${fieldName} is invalid.`);
  }
};
