import type { EdgeApiDefinition, EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import { isDataApiWriteOperation } from '../data-api/dataApiProtectedTableWrites';

/**
 * Owner decision 2026-12-06 (A3, p-75 URE-1.3): an installed package may READ core content but
 * never edit or override it. Until p-76 adds the `isBase` flag, core content is defined by the
 * control-plane table prefix: Edge models over `base_*` tables and the APIs / studio-meta on them.
 *
 * A package may ship a new read-only model or API over a `base_*` table. It may not replace an
 * existing `base_*` model, API or studio-meta, and may not ship a write operation on a `base_*` table.
 */
const CORE_TABLE_PREFIX = 'base_';

export const isCoreContentModel = (model: Pick<EdgeModelDefinition, 'objectName'> | null | undefined): boolean =>
  Boolean(model) && String(model?.objectName ?? '').trim().toLowerCase().startsWith(CORE_TABLE_PREFIX);

/** Error text when a package Edge model would replace a core model, else null. */
export const packageEdgeModelCoreViolation = (
  incoming: Pick<EdgeModelDefinition, 'id' | 'objectName'>,
  existing: Pick<EdgeModelDefinition, 'objectName'> | null | undefined,
): string | null => {
  if (existing && isCoreContentModel(existing)) {
    return `Edge model "${incoming.id}" would replace core model on "${existing.objectName}"; packages may only read core content.`;
  }
  return null;
};

/** Error text when a package Edge API would write or replace core content, else null. */
export const packageEdgeApiCoreViolation = (
  incoming: Pick<EdgeApiDefinition, 'id' | 'operations'>,
  model: Pick<EdgeModelDefinition, 'objectName'> | null | undefined,
  existingApiModel: Pick<EdgeModelDefinition, 'objectName'> | null | undefined,
): string | null => {
  if (existingApiModel && isCoreContentModel(existingApiModel)) {
    return `Edge API "${incoming.id}" would replace a core API on "${existingApiModel.objectName}"; packages may only read core content.`;
  }
  if (isCoreContentModel(model) && incoming.operations.some(isDataApiWriteOperation)) {
    return `Edge API "${incoming.id}" writes core table "${model?.objectName}"; packages may only read core content.`;
  }
  return null;
};

/** Error text when package studio-meta would replace the metadata of a core model, else null. */
export const packageStudioMetaCoreViolation = (
  edgeModelId: string,
  model: Pick<EdgeModelDefinition, 'objectName'> | null | undefined,
  existedMeta: boolean,
): string | null => {
  if (existedMeta && isCoreContentModel(model)) {
    return `Edge model studio-meta "${edgeModelId}" would replace core metadata on "${model?.objectName}"; packages may only read core content.`;
  }
  return null;
};
