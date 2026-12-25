import { Op, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../../db/controlPlaneSequelize';
import { fromId, toId } from '../workflowDbValues';
import { getWorkflowRevisionModel } from '../workflowSequelizeModels';
import type { WorkflowModel } from '../awm/types';

/**
 * Parsed workflow definitions by revision id, for the engine scanners (issue #326). A revision's
 * definition never changes after it is created, so an entry cannot go stale. Bounded, least recently
 * used out first, and kept per connection: another database reuses the same ids.
 *
 * Callers share the parsed object and must not change it.
 */
const MAX_REVISION_MODELS = 100;

const cachesBySequelize = new WeakMap<Sequelize, Map<number, WorkflowModel>>();

const currentCache = (): Map<number, WorkflowModel> => {
  const sequelize = getControlPlaneSequelize();
  let cache = cachesBySequelize.get(sequelize);
  if (!cache) {
    cache = new Map();
    cachesBySequelize.set(sequelize, cache);
  }
  return cache;
};

/** The definitions of the given revisions; reads only the unknown ones, with one query. */
export async function getWorkflowRevisionModelsByIds(revisionIds: readonly number[]): Promise<Map<number, WorkflowModel>> {
  const cache = currentCache();
  const found = new Map<number, WorkflowModel>();
  const missing: number[] = [];
  for (const id of new Set(revisionIds)) {
    const model = cache.get(id);
    if (model) {
      found.set(id, model);
      cache.delete(id);
      cache.set(id, model);
    } else {
      missing.push(id);
    }
  }
  if (missing.length === 0) return found;

  const rows = await getWorkflowRevisionModel().findAll({
    where: { id: { [Op.in]: missing.map(toId) } },
    attributes: ['id', 'definitionJson'],
    raw: true,
  });
  for (const row of rows) {
    const model = JSON.parse(row.definitionJson) as WorkflowModel;
    found.set(fromId(row.id), model);
    cache.set(fromId(row.id), model);
  }
  for (const id of cache.keys()) {
    if (cache.size <= MAX_REVISION_MODELS) break;
    cache.delete(id);
  }
  return found;
}

export async function getWorkflowRevisionModelById(revisionId: number): Promise<WorkflowModel | undefined> {
  return (await getWorkflowRevisionModelsByIds([revisionId])).get(revisionId);
}
