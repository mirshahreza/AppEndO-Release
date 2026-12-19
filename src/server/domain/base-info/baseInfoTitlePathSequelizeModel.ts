import { DataTypes, QueryTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { sqlIdInList } from '../../db/sqlIdList';
import {
  getControlPlaneSequelize,
  controlPlaneSequelizeSyncOptions,
} from '../../db/controlPlaneSequelize';

type BaseInfoTitlePathRow = {
  baseInfoId: string;
  cultureId: string;
  titlePath: string;
};

type BaseInfoTitlePathModel = Model<BaseInfoTitlePathRow, BaseInfoTitlePathRow> & BaseInfoTitlePathRow;

let cachedModel: ModelStatic<BaseInfoTitlePathModel> | null = null;

function getBaseInfoTitlePathModel(sequelize: Sequelize): ModelStatic<BaseInfoTitlePathModel> {
  if (cachedModel) {
    return cachedModel;
  }

  cachedModel = sequelize.define<BaseInfoTitlePathModel>(
    'BaseInfoTitlePath',
    {
      baseInfoId: {
        type: DataTypes.STRING(64),
        primaryKey: true,
        field: 'base_info_id',
      },
      cultureId: {
        type: DataTypes.STRING(32),
        primaryKey: true,
        field: 'culture_id',
      },
      titlePath: {
        type: DataTypes.TEXT,
        allowNull: false,
        field: 'title_path',
      },
    },
    {
      tableName: 'base_info_title_path',
      timestamps: false,
    },
  );

  return cachedModel;
}

export async function ensureBaseInfoTitlePathTable(): Promise<void> {
  const sequelize = await getControlPlaneSequelize();
  const model = getBaseInfoTitlePathModel(sequelize);
  await model.sync(controlPlaneSequelizeSyncOptions(sequelize));
}

export async function listBaseInfoTitlePathsForCulture(
  cultureId: string,
  baseInfoIds: string[],
): Promise<Map<string, string>> {
  const uniqueIds = [...new Set(baseInfoIds.map((id) => id.trim()).filter(Boolean))];
  if (uniqueIds.length === 0) {
    return new Map();
  }

  const sequelize = getControlPlaneSequelize();
  if (sequelize.getDialect() === 'mssql') {
    const idList = sqlIdInList('mssql', 'base_info_id', uniqueIds, { paramName: 'titlePathIdsJson' });
    const rows = await sequelize.query<{ base_info_id: string; title_path: string }>(
      `SELECT base_info_id, title_path
       FROM base_info_title_path
       WHERE culture_id = :cultureId
         AND ${idList.predicateSql}`,
      {
        type: QueryTypes.SELECT,
        replacements: { cultureId: cultureId.trim(), ...idList.replacements },
      },
    );
    return new Map(rows.map((row) => [String(row.base_info_id), String(row.title_path ?? '')]));
  }

  const model = getBaseInfoTitlePathModel(sequelize);
  const rows = await model.findAll({
    where: {
      cultureId: cultureId.trim(),
      baseInfoId: uniqueIds,
    },
  });

  return new Map(rows.map((row) => [row.baseInfoId, row.titlePath]));
}

export async function upsertBaseInfoTitlePaths(
  cultureId: string,
  entries: Array<{ baseInfoId: string; titlePath: string }>,
): Promise<void> {
  const normalizedCultureId = cultureId.trim();
  if (!normalizedCultureId || entries.length === 0) {
    return;
  }

  const sequelize = await getControlPlaneSequelize();
  const model = getBaseInfoTitlePathModel(sequelize);

  const normalizedEntries = entries
    .map((entry) => ({
      baseInfoId: entry.baseInfoId.trim(),
      cultureId: normalizedCultureId,
      titlePath: entry.titlePath.trim(),
    }))
    .filter((entry) => entry.baseInfoId && entry.titlePath);

  if (normalizedEntries.length === 0) {
    return;
  }

  const chunkSize = 500;

  for (let offset = 0; offset < normalizedEntries.length; offset += chunkSize) {
    const chunk = normalizedEntries.slice(offset, offset + chunkSize);

    if (sequelize.getDialect() === 'mssql') {
      await sequelize.query(
        `MERGE dbo.base_info_title_path AS target
         USING (
           SELECT base_info_id, culture_id, title_path
           FROM OPENJSON(:rowsJson)
           WITH (
             base_info_id NVARCHAR(64) '$.baseInfoId',
             culture_id NVARCHAR(32) '$.cultureId',
             title_path NVARCHAR(MAX) '$.titlePath'
           )
         ) AS source
         ON target.base_info_id = source.base_info_id
          AND target.culture_id = source.culture_id
         WHEN MATCHED THEN
           UPDATE SET title_path = source.title_path
         WHEN NOT MATCHED THEN
           INSERT (base_info_id, culture_id, title_path)
           VALUES (source.base_info_id, source.culture_id, source.title_path);`,
        {
          replacements: {
            rowsJson: JSON.stringify(chunk.map((entry) => ({
              baseInfoId: entry.baseInfoId,
              cultureId: entry.cultureId,
              titlePath: entry.titlePath,
            }))),
          },
        },
      );
      continue;
    }

    await model.bulkCreate(chunk, {
      updateOnDuplicate: ['titlePath'],
    });
  }
}

async function deleteBaseInfoTitlePathsForIds(baseInfoIds: string[]): Promise<void> {
  const uniqueIds = [...new Set(baseInfoIds.map((id) => id.trim()).filter(Boolean))];
  if (uniqueIds.length === 0) {
    return;
  }

  await ensureBaseInfoTitlePathTable();
  const sequelize = await getControlPlaneSequelize();
  const model = getBaseInfoTitlePathModel(sequelize);
  await model.destroy({
    where: { baseInfoId: uniqueIds },
  });
}
