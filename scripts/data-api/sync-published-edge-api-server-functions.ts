/**
 * Republish every published Edge API whose managed server functions are behind
 * the current Data API route codegen (isEdgeApiPublishCurrent === false).
 *
 * Run after codegen changes so dev boot / manual publish does not dirty git on main.
 *
 *   npx tsx scripts/data-api/sync-published-edge-api-server-functions.ts
 *   npx tsx scripts/data-api/sync-published-edge-api-server-functions.ts --dry-run
 */
import { enrichEdgeApiOperationsFromModel } from '../../src/shared/lib/edgeApiOperations';
import { listEdgeApiDefinitions } from '../../src/server/services/data-api/edgeApiStore';
import { getEdgeModelById } from '../../src/server/services/data-api/edgeModelStore';
import {
  isEdgeApiPublishCurrent,
  publishEdgeApiDefinition,
} from '../../src/server/services/data-api/edgeApiPublisher';
import { ensureVerticalMemberDirectoryListRuntime } from '../../src/server/domain/vertical/routes/verticalMemberDirectory/ensureVerticalMemberDirectoryListRuntime';

const dryRun = process.argv.includes('--dry-run');

let stale = 0;
let republished = 0;
let skippedUnpublished = 0;
let skippedMissingModel = 0;

for (const definition of listEdgeApiDefinitions()) {
  if (!definition.publishedAt) {
    skippedUnpublished += 1;
    continue;
  }
  const model = getEdgeModelById(definition.edgeModelId);
  if (!model) {
    skippedMissingModel += 1;
    console.warn(`skip ${definition.id} (${definition.key}): edge model ${definition.edgeModelId} missing`);
    continue;
  }
  const operations = enrichEdgeApiOperationsFromModel(definition.operations, model)
    .filter((operation) => operation.enabled);
  if (operations.length === 0) {
    continue;
  }
  if (isEdgeApiPublishCurrent(definition, model, operations)) {
    continue;
  }
  stale += 1;
  console.log(`stale: ${definition.key} (${definition.id})`);
  if (!dryRun) {
    publishEdgeApiDefinition(definition.id);
    republished += 1;
  }
}

if (!dryRun && republished > 0) {
  ensureVerticalMemberDirectoryListRuntime();
}

console.log(
  JSON.stringify({
    dryRun,
    stale,
    republished,
    skippedUnpublished,
    skippedMissingModel,
  }),
);

if (dryRun && stale > 0) {
  process.exitCode = 2;
}