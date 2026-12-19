import { resolveBaseInfoCultureId } from '../../../shared/lib/baseInfoCultureTranslations';
import {
  persistBaseInfoLocaleTextsWithSqlMirror,
  readBaseInfoLocaleTexts,
} from './baseInfoCultureTranslationStore';
import {
  mapBaseInfoRowsForCulture,
  toViewOrderNumber,
} from './baseInfoListMapping';
import {
  assignBaseInfoTitlePathForNewNode,
  recomputeBaseInfoTitlePathsForSubtree,
  shouldRecomputeBaseInfoTitlePathsAfterSave,
} from './baseInfoTitlePath';
import {
  calculateBaseInfoHierarchicalId as allocateBaseInfoHierarchicalId,
  insertBaseInfoNodeWithHid,
} from './baseInfoHid';
import { Op, QueryTypes, type Order, type Transaction, type WhereOptions } from 'sequelize';
import { readControlPlaneProvider } from '../users/userQueryHelpers';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { getUserProfileModel } from '../users/userSequelizeModels';
import { toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { containsLiteral, startsWithLiteral } from '../../db/controlPlaneTextFilters';
import {
  BASE_INFO_ORDER,
  findBaseInfoRows,
  getBaseInfoModel,
  getContactMessageModel,
  toBaseInfoRow,
  type BaseInfoAttributes,
} from './baseInfoSequelizeModels';
import {
  getRoleAttributeModel,
  getSettingsAttributeModel,
  getUserAttributeModel,
} from '../attributes/attributeSequelizeModels';
import {
  getScopeMembershipEventModel,
  getScopeMembershipModel,
  getScopeRoleMembershipEventModel,
  getScopeRoleMembershipModel,
} from '../scope-memberships/scopeMembershipSequelizeModels';
import { sqlIdInList } from '../../db/sqlIdList';
import {
  readCachedBaseInfoEnrichmentRow,
  writeCachedBaseInfoEnrichmentRow,
} from './baseInfoEnrichmentBatchCache';

const parseListFilters = (
  cultureId: string,
  activeClause: string,
  rootClause: string,
  params: unknown[],
) => ({
  cultureId: resolveBaseInfoCultureId(cultureId),
  includeInactive: activeClause.trim() === '',
  root: rootClause.trim() ? String(params[0] ?? '').trim() || undefined : undefined,
});

const buildRootWhere = (root?: string): WhereOptions<BaseInfoAttributes> => {
  if (!root) return {};
  return {
    [Op.or]: [{ id: root }, { parentId: root }],
  };
};

const optionsAttributes: Array<keyof BaseInfoAttributes> = [
  'id',
  'parentId',
  'title',
  'value',
  'isActive',
  'viewOrder',
  'note',
  'uiColor',
  'uiHtml',
];

const treeAttributes: Array<keyof BaseInfoAttributes> = [
  ...optionsAttributes,
  'shortName',
  'metadata',
];

const listOrderBy: Order = BASE_INFO_ORDER;

const treeListOrderBy: Order = [['parentId', 'ASC'], ...BASE_INFO_ORDER];

export async function listBaseInfoOptionsRows(
  cultureId: string,
  activeClause: string,
  rootClause: string,
  params: unknown[],
) {
  const { cultureId: resolvedCultureId, includeInactive, root } = parseListFilters(
    cultureId,
    activeClause,
    rootClause,
    params,
  );
  const rows = await findBaseInfoRows({
    attributes: optionsAttributes,
    where: {
      ...buildRootWhere(root),
      ...(includeInactive ? {} : { isActive: true }),
    },
    order: listOrderBy,
  });
  return mapBaseInfoRowsForCulture(rows, resolvedCultureId, (row, context) => ({
    id: row.id,
    parent_id: row.parentId,
    label: context.label,
    title: row.title,
    title_path: context.titlePath,
    short_name: row.shortName,
    value: row.value,
    is_active: row.isActive,
    view_order: toViewOrderNumber(row.viewOrder),
    note: context.resolvedNote,
    ui_color: row.uiColor,
    ui_html: row.uiHtml,
  }));
}

export async function listBaseInfoTreeRows(
  cultureId: string,
  activeClause: string,
  rootClause: string,
  params: unknown[],
) {
  const { cultureId: resolvedCultureId, includeInactive, root } = parseListFilters(
    cultureId,
    activeClause,
    rootClause,
    params,
  );
  const rows = await findBaseInfoRows({
    attributes: treeAttributes,
    where: {
      ...buildRootWhere(root),
      ...(includeInactive ? {} : { isActive: true }),
    },
    order: treeListOrderBy,
  });
  return mapBaseInfoRowsForCulture(rows, resolvedCultureId, (row, context) => ({
    id: row.id,
    parent_id: row.parentId,
    label: context.label,
    title: row.title,
    title_path: context.titlePath,
    short_name: row.shortName,
    note: row.note,
    note_display: context.resolvedNote,
    metadata: row.metadata,
    value: row.value,
    is_active: row.isActive,
    view_order: toViewOrderNumber(row.viewOrder),
    ui_color: row.uiColor,
    ui_html: row.uiHtml,
  }));
}

const parseChildrenFilters = (
  titleColumn: string,
  whereClause: string,
  activeClause: string,
  params: unknown[],
) => {
  const trimmedWhere = whereClause.trim();
  let parentFilter: { parentId: string | null } | { id: string } | { parentId: null } = { parentId: null };

  if (trimmedWhere.includes('parent_id =')) {
    parentFilter = { parentId: String(params[0] ?? '') };
  } else if (trimmedWhere.includes('n.id =') || trimmedWhere.endsWith('id = ?')) {
    parentFilter = { id: String(params[0] ?? '') };
  }

  return {
    cultureId: resolveBaseInfoCultureId(titleColumn),
    includeInactive: activeClause.trim() === '',
    parentFilter,
  };
};

const loadChildPresence = async (nodeIds: string[], includeInactive: boolean) => {
  if (nodeIds.length === 0) return new Set<string>();

  const parents = await getBaseInfoModel().findAll({
    attributes: ['parentId'],
    where: {
      parentId: { [Op.in]: nodeIds },
      ...(includeInactive ? {} : { isActive: true }),
    },
    group: ['parent_id'],
    raw: true,
  });

  return new Set(parents.map((row) => row.parentId).filter((id): id is string => Boolean(id)).map(String));
};

export async function listBaseInfoChildrenRows(
  cultureId: string,
  whereClause: string,
  activeClause: string,
  includeInactive: boolean,
  params: unknown[],
) {
  const { cultureId: resolvedCultureId, includeInactive: includeInactiveFromClause, parentFilter } =
    parseChildrenFilters(cultureId, whereClause, activeClause, params);
  const effectiveIncludeInactive = includeInactive || includeInactiveFromClause;

  const rows = await findBaseInfoRows({
    attributes: treeAttributes,
    where: {
      ...parentFilter,
      ...(effectiveIncludeInactive ? {} : { isActive: true }),
    },
    order: listOrderBy,
  });

  const parentsWithChildren = await loadChildPresence(
    rows.map((row) => row.id),
    includeInactive,
  );

  const mapped = await mapBaseInfoRowsForCulture(rows, resolvedCultureId, (row, context) => ({
    id: row.id,
    parent_id: row.parentId,
    label: context.label,
    title: row.title,
    title_path: context.titlePath,
    short_name: row.shortName,
    note: row.note,
    note_display: context.resolvedNote,
    metadata: row.metadata,
    value: row.value,
    is_active: row.isActive,
    view_order: toViewOrderNumber(row.viewOrder),
    ui_color: row.uiColor,
    ui_html: row.uiHtml,
  }));

  return mapped.map((row) => ({
    ...row,
    has_children: parentsWithChildren.has(String(row.id)),
  }));
}

/**
 * Single-node payload for Designer / form edit loads.
 * CamelCase matches POST/PUT body fields (list/children stay snake_case).
 */
export async function getBaseInfoNodeForForm(nodeId: string) {
  const trimmed = nodeId.trim();
  if (!trimmed) {
    return undefined;
  }

  const [row] = await findBaseInfoRows({
    attributes: treeAttributes,
    where: { id: trimmed },
  });
  if (!row) {
    return undefined;
  }

  const locales = readBaseInfoLocaleTexts(row.id, {
    title: row.title,
    note: row.note,
  });

  return {
    id: row.id,
    parentId: row.parentId,
    title: row.title,
    shortName: row.shortName,
    viewOrder: toViewOrderNumber(row.viewOrder),
    note: row.note,
    metadata: row.metadata,
    value: row.value,
    isActive: row.isActive,
    uiColor: row.uiColor,
    uiHtml: row.uiHtml,
    locales,
  };
}

export async function insertBaseInfoNode(params: unknown[]) {
  const [
    parentId,
    childDigits,
    title,
    shortName,
    viewOrder,
    note,
    metadata,
    value,
    isActive,
    uiColor,
    uiHtml,
    locales,
    actorId,
  ] = params as [
    string | null,
    number,
    string | null,
    string | null,
    number | string | null,
    string | null,
    string | null,
    number | null,
    boolean | null,
    string | null,
    string | null,
    Record<string, { title?: string; note?: string }> | null | undefined,
    number | null,
  ];

  const id = await insertBaseInfoNodeWithHid({
    parentId,
    childDigits,
    title,
    shortName,
    viewOrder,
    note,
    metadata,
    value,
    isActive,
    uiColor,
    uiHtml,
    actorId,
    idExists: async (candidate) => Boolean(await findBaseInfoIdExists(candidate)),
    insert: async (row) => {
      await getBaseInfoModel().create({
        id: row.id,
        parentId: row.parentId,
        title: row.title,
        shortName: row.shortName,
        ...(row.viewOrder !== null && row.viewOrder !== undefined ? { viewOrder: row.viewOrder } : {}),
        note: row.note,
        metadata: row.metadata,
        ...(row.value !== null && row.value !== undefined ? { value: row.value } : {}),
        isActive: row.isActive,
        uiColor: row.uiColor,
        uiHtml: row.uiHtml,
        createdBy: toDbBigintOrNull(row.actorId),
        updatedBy: toDbBigintOrNull(row.actorId),
      });
    },
  });

  persistBaseInfoLocaleTextsWithSqlMirror(id, title, locales ?? undefined);
  await assignBaseInfoTitlePathForNewNode(id);

  return { id };
}

export async function updateBaseInfoNode(params: unknown[]) {
  const [
    title,
    shortName,
    viewOrder,
    note,
    metadata,
    value,
    isActive,
    uiColor,
    uiHtml,
    locales,
    actorId,
    nodeId,
  ] = params as [
    string | null,
    string | null,
    number | string | null,
    string | null,
    string | null,
    number | null,
    boolean | null,
    string | null,
    string | null,
    Record<string, { title?: string; note?: string }> | null | undefined,
    number | null,
    string,
  ];

  const existing = await getBaseInfoModel().findOne({
    attributes: ['title'],
    where: { id: nodeId },
    raw: true,
  });
  if (!existing) {
    throw new Error(`Base Info node "${nodeId}" was not found.`);
  }

  await getBaseInfoModel().update(
    {
      title,
      shortName,
      ...(viewOrder !== null && viewOrder !== undefined ? { viewOrder } : {}),
      note,
      metadata,
      ...(value !== null && value !== undefined ? { value } : {}),
      isActive: isActive ?? true,
      uiColor,
      uiHtml,
      updatedBy: toDbBigintOrNull(actorId),
      updatedAt: new Date(),
    },
    { where: { id: nodeId } },
  );

  persistBaseInfoLocaleTextsWithSqlMirror(nodeId, title, locales ?? undefined);

  if (shouldRecomputeBaseInfoTitlePathsAfterSave({
    previousCanonicalTitle: existing.title,
    nextCanonicalTitle: title,
    locales,
  })) {
    await recomputeBaseInfoTitlePathsForSubtree(nodeId);
  }
}

const remapStoredBaseInfoValue = (value: unknown, previousId: string, updatedId: string): unknown => {
  if (typeof value === 'string') {
    return value === previousId ? updatedId : value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => remapStoredBaseInfoValue(entry, previousId, updatedId));
  }
  return value;
};

const remapAttributeValueText = (
  valueText: string | null,
  previousId: string,
  updatedId: string,
): string | null => {
  if (valueText === null) return null;
  const trimmed = valueText.trim();
  if (!trimmed) return valueText;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const remapped = remapStoredBaseInfoValue(parsed, previousId, updatedId);
    return JSON.stringify(remapped);
  } catch {
    return trimmed === previousId ? updatedId : valueText;
  }
};

type RemapBaseInfoSubtreeByMapInput = {
  oldRootId: string;
  nextParentId?: string | null;
  actorId: number | null;
  mapId: (id: string) => string;
};

/** Points every reference to Base Info node `previousId` at `updatedId`, inside the rename transaction. */
const remapBaseInfoReferences = async (
  previousId: string,
  updatedId: string,
  actor: string | null,
  transaction: Transaction,
): Promise<void> => {
  const now = new Date();
  await getBaseInfoModel().update({ parentId: updatedId }, { where: { parentId: previousId }, transaction });
  await getContactMessageModel().update({ topicCode: updatedId }, { where: { topicCode: previousId }, transaction });
  for (const field of ['genderCode', 'personTypeCode'] as const) {
    await getUserProfileModel().update({ [field]: updatedId }, { where: { [field]: previousId }, transaction });
  }
  await getSettingsAttributeModel().update(
    { baseInfoRootId: updatedId },
    { where: { baseInfoRootId: previousId }, transaction },
  );
  await getScopeMembershipModel().update(
    { nodeId: updatedId, updatedBy: actor, updatedAt: now },
    { where: { nodeId: previousId }, transaction },
  );
  await getScopeMembershipEventModel().update({ nodeId: updatedId }, { where: { nodeId: previousId }, transaction });
  await getScopeRoleMembershipModel().update(
    { nodeId: updatedId, updatedBy: actor, updatedAt: now },
    { where: { nodeId: previousId }, transaction },
  );
  await getScopeRoleMembershipEventModel().update({ nodeId: updatedId }, { where: { nodeId: previousId }, transaction });

  for (const model of [getUserAttributeModel(), getRoleAttributeModel()]) {
    const rows = await (model as ReturnType<typeof getUserAttributeModel>).findAll({
      attributes: ['id', 'valueText'],
      where: { valueText: containsLiteral(previousId) },
      transaction,
      raw: true,
    });
    for (const row of rows) {
      const nextValueText = remapAttributeValueText(row.valueText, previousId, updatedId);
      if (nextValueText !== row.valueText) {
        await (model as ReturnType<typeof getUserAttributeModel>).update(
          { valueText: nextValueText, updatedBy: actor, updatedAt: now },
          { where: { id: String(row.id) }, transaction },
        );
      }
    }
  }
};

export async function remapBaseInfoSubtreeByMap(input: RemapBaseInfoSubtreeByMapInput): Promise<void> {
  const { oldRootId, actorId, mapId } = input;
  const actor = toDbBigintOrNull(actorId);
  const normalizedNextParentId = input.nextParentId === undefined
    ? undefined
    : (String(input.nextParentId ?? '').trim() || null);

  const descendants = (await getBaseInfoModel().findAll({
    attributes: ['id'],
    where: {
      [Op.or]: [{ id: oldRootId }, { id: startsWithLiteral(`${oldRootId}.`) }],
    },
    raw: true,
  })).map((row) => ({ id: String(row.id) }));

  const idMap = new Map<string, string>();
  for (const node of descendants) {
    const updatedId = mapId(node.id);
    if (updatedId !== node.id) {
      idMap.set(node.id, updatedId);
    }
  }
  if (idMap.size === 0) return;

  const shallowFirst = [...descendants].sort((a, b) => a.id.length - b.id.length);
  const deepestFirst = [...descendants].sort((a, b) => b.id.length - a.id.length);

  await getControlPlaneSequelize().transaction(async (transaction) => {
    const baseInfo = getBaseInfoModel();
    for (const node of shallowFirst) {
      const updatedId = idMap.get(node.id);
      if (!updatedId) continue;

      const raw = await baseInfo.findOne({ where: { id: node.id }, transaction, raw: true });
      if (!raw) {
        throw new Error(`Base Info node "${node.id}" was not found.`);
      }
      const row = toBaseInfoRow(raw);
      const remappedParentId = node.id === oldRootId && normalizedNextParentId !== undefined
        ? normalizedNextParentId
        : row.parentId && idMap.has(row.parentId)
          ? idMap.get(row.parentId)!
          : row.parentId;

      await baseInfo.create({
        id: updatedId,
        parentId: remappedParentId,
        title: row.title,
        shortName: row.shortName,
        ...(row.viewOrder !== null ? { viewOrder: row.viewOrder } : {}),
        note: row.note,
        metadata: row.metadata,
        value: row.value,
        isActive: row.isActive,
        uiColor: row.uiColor,
        uiHtml: row.uiHtml,
        createdAt: row.createdAt,
        createdBy: row.createdBy,
        updatedBy: actor,
        updatedAt: new Date(),
      }, { transaction });
    }

    for (const [previousId, updatedId] of idMap) {
      await remapBaseInfoReferences(previousId, updatedId, actor, transaction);
    }

    for (const node of deepestFirst) {
      if (!idMap.has(node.id)) continue;
      await baseInfo.destroy({ where: { id: node.id }, transaction });
    }
  });

  const newRootId = mapId(oldRootId);
  await recomputeBaseInfoTitlePathsForSubtree(newRootId);
}

export async function renameBaseInfoSubtree(params: unknown[]) {
  const [oldId, newId, nextParentId, , actorId] = params as [
    string,
    string,
    string | null | undefined,
    string,
    number | null,
  ];
  await remapBaseInfoSubtreeByMap({
    oldRootId: oldId,
    nextParentId,
    actorId,
    mapId: (id) => (id === oldId ? newId : `${newId}${id.slice(oldId.length)}`),
  });
}

export async function findBaseInfoNodeById(nodeId: string) {
  const row = await getBaseInfoModel().findOne({
    attributes: ['id', 'parentId'],
    where: { id: nodeId },
    raw: true,
  });
  return row ? { id: String(row.id), parent_id: row.parentId } : undefined;
}

export async function findBaseInfoDescendantCycle(movedNodeId: string, nextParentId: string) {
  if (nextParentId === movedNodeId || nextParentId.startsWith(`${movedNodeId}.`)) {
    return { id: nextParentId };
  }
  return undefined;
}

export async function calculateBaseInfoHierarchicalId(nextParentId: string | null, sourceDigits: number) {
  const id = await allocateBaseInfoHierarchicalId({
    parentId: nextParentId,
    childDigits: sourceDigits,
    idExists: async (candidate) => Boolean(await findBaseInfoIdExists(candidate)),
  });
  return { id };
}

const siblingOrderBy: Order = BASE_INFO_ORDER;

export async function listBaseInfoRootSiblingIds() {
  const rows = await getBaseInfoModel().findAll({
    attributes: ['id'],
    where: { parentId: null },
    order: siblingOrderBy,
    raw: true,
  });
  return rows.map((row) => ({ id: String(row.id) }));
}

export async function listBaseInfoChildSiblingIds(parentId: string) {
  const rows = await getBaseInfoModel().findAll({
    attributes: ['id'],
    where: { parentId },
    order: siblingOrderBy,
    raw: true,
  });
  return rows.map((row) => ({ id: String(row.id) }));
}

export async function updateBaseInfoSiblingOrder(params: unknown[]) {
  const [parentId, viewOrder, actorId, nodeId] = params as [
    string | null,
    number,
    number | null,
    string,
  ];

  await getBaseInfoModel().update(
    {
      parentId,
      viewOrder,
      updatedBy: toDbBigintOrNull(actorId),
      updatedAt: new Date(),
    },
    { where: { id: nodeId } },
  );

  await recomputeBaseInfoTitlePathsForSubtree(nodeId);
}

export async function findBaseInfoIdExists(nodeId: string) {
  const row = await getBaseInfoModel().findOne({
    attributes: ['id'],
    where: { id: nodeId },
    raw: true,
  });
  return row ? { id: String(row.id) } : undefined;
}

export async function findBaseInfoChildId(nodeId: string) {
  const row = await getBaseInfoModel().findOne({
    attributes: ['id'],
    where: { parentId: nodeId },
    raw: true,
  });
  return row ? { id: String(row.id) } : undefined;
}

export async function deleteBaseInfoNode(nodeId: string) {
  await getBaseInfoModel().destroy({
    where: { id: nodeId },
  });
}

export async function setBaseInfoActive(isActive: boolean, actorId: number | null, nodeId: string) {
  await getBaseInfoModel().update(
    {
      isActive,
      updatedBy: toDbBigintOrNull(actorId),
      updatedAt: new Date(),
    },
    { where: { id: nodeId } },
  );
}

type BaseInfoEnrichmentSqlRow = {
  id: string;
  parent_id: string | null;
  title: string | null;
  short_name: string | null;
  view_order: number | string | null;
  note: string | null;
  metadata: string | null;
  value: number | null;
  is_active: boolean | number;
  ui_color: string | null;
  ui_html: string | null;
  created_at: Date | string | null;
  created_by: bigint | number | null;
  updated_at: Date | string | null;
  updated_by: bigint | number | null;
};

const toDateOrNull = (value: Date | string | null): Date | null => {
  if (value == null) return null;
  if (value instanceof Date) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

async function listBaseInfoEnrichmentRowsByOpenJson(ids: string[]) {
  const sequelize = getControlPlaneSequelize();
  const idList = sqlIdInList(sequelize.getDialect(), 'id', ids, { paramName: 'baseInfoIdsJson' });
  const sqlRows = await sequelize.query<BaseInfoEnrichmentSqlRow>(
    `SELECT id, parent_id, title, short_name, view_order, note, metadata, value,
            is_active, ui_color, ui_html, created_at, created_by, updated_at, updated_by
     FROM base_info
     WHERE ${idList.predicateSql}`,
    { type: QueryTypes.SELECT, replacements: idList.replacements },
  );
  return sqlRows.map((row) => ({
    id: String(row.id),
    parentId: row.parent_id,
    title: row.title,
    shortName: row.short_name,
    viewOrder: row.view_order == null ? null : Number(row.view_order),
    note: row.note,
    metadata: row.metadata,
    value: row.value,
    isActive: row.is_active === true || row.is_active === 1,
    uiColor: row.ui_color,
    uiHtml: row.ui_html,
    createdAt: toDateOrNull(row.created_at),
    createdBy: row.created_by === null ? null : String(row.created_by),
    updatedAt: toDateOrNull(row.updated_at),
    updatedBy: row.updated_by === null ? null : String(row.updated_by),
  }));
}

/** Uncached load — used by cache wrapper and tests. */
async function listBaseInfoEnrichmentRowsByIdsUncached(ids: string[], cultureId = 'us') {
  const uniqueIds = [...new Set(ids.map((item) => item.trim()).filter(Boolean))];
  if (uniqueIds.length === 0) {
    return [];
  }

  const rows = readControlPlaneProvider() === 'sqlserver'
    ? await listBaseInfoEnrichmentRowsByOpenJson(uniqueIds)
    : await findBaseInfoRows({ where: { id: { [Op.in]: uniqueIds } } });

  return mapBaseInfoRowsForCulture(rows, cultureId, (row, context) => ({
    id: row.id,
    parent_id: row.parentId,
    title: context.label,
    title_canonical: row.title,
    title_path: context.titlePath,
    short_name: row.shortName,
    view_order: toViewOrderNumber(row.viewOrder),
    note: context.resolvedNote,
    note_canonical: row.note,
    metadata: row.metadata,
    value: row.value,
    is_active: row.isActive,
    ui_color: row.uiColor,
    ui_html: row.uiHtml,
    created_at: row.createdAt?.toISOString() ?? null,
    created_by: row.createdBy !== null ? String(row.createdBy) : null,
    updated_at: row.updatedAt?.toISOString() ?? null,
    updated_by: row.updatedBy !== null ? String(row.updatedBy) : null,
  }));
}

export async function listBaseInfoEnrichmentRowsByIds(ids: string[], cultureId = 'us') {
  const uniqueIds = [...new Set(ids.map((item) => item.trim()).filter(Boolean))];
  if (uniqueIds.length === 0) {
    return [];
  }
  const hits = new Map<string, Record<string, unknown>>();
  const missing: string[] = [];
  for (const id of uniqueIds) {
    const cached = readCachedBaseInfoEnrichmentRow(cultureId, id);
    if (cached === undefined) {
      missing.push(id);
      continue;
    }
    if (cached) {
      hits.set(id, cached);
    }
  }
  if (missing.length > 0) {
    const fetched = await listBaseInfoEnrichmentRowsByIdsUncached(missing, cultureId);
    const found = new Set<string>();
    for (const row of fetched) {
      const id = String(row.id ?? '').trim();
      if (!id) {
        continue;
      }
      found.add(id);
      hits.set(id, row);
      writeCachedBaseInfoEnrichmentRow(cultureId, id, row);
    }
    for (const id of missing) {
      if (!found.has(id)) {
        writeCachedBaseInfoEnrichmentRow(cultureId, id, null);
      }
    }
  }
  return uniqueIds.flatMap((id) => {
    const row = hits.get(id);
    return row ? [row] : [];
  });
}
