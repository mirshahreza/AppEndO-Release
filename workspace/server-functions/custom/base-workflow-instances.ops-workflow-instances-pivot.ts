/**
 * Data API · Workflow instances pivot · pivot
 *
 * Definition : ea_ops_workflow_instances_pivot
 * Operation  : ops_workflow_instances-pivot (POST /api/ops/ops_workflow_instances/pivot)
 * Model      : BaseWorkflowInstances (em_ops_workflow_instances)
 *
 * Runtime engine: DATA_API (Sequelize DataApiExecutor).
 * Custom handlers that bypass DataApiExecutor must call emitRecordEvent.
 * Handler below mirrors the published Sequelize operation implementation.
 */

import { QueryTypes } from 'sequelize';
import {
  parsePositiveInt,
  parseFilterQuery,
  buildWhereFromFilter,
  parseSearchQuery,
  buildSearchWhere,
  resolveSearchableFields,
  parseSortQuery,
  parseIncludeAliases,
  buildIncludeOptionsFromOperation,
  buildQueryAttributes,
  resolveReadableAttributes,
  resolveLookupWhere,
} from '@/server/services/data-api/dataApiQuery';
import { applyDataApiAuditFields } from '@/server/services/data-api/dataApiAuditFields';
import { applyFieldEnrichments, resolveDataApiLang } from '@/server/services/data-api/dataApiFieldEnrichment';
import { resolveDataApiListIncludeCount } from '@/server/services/data-api/dataApiListCount';
import { resolvePrimaryKeyWhere } from '@/server/services/data-api/sequelize/buildDynamicModel';
import { resolvePublishedEdgeModel, resolveFieldEnrichmentDeps } from '@/server/services/data-api/dataApiPublishedRuntime';
import { executePivot } from '@/server/services/data-api/pivotExecute';

const EDGE_MODEL_ID = "em_ops_workflow_instances";
const EDGE_API_DEFINITION_ID = "ea_ops_workflow_instances_pivot";
const EDGE_API_OPERATION_ID = "ops_workflow_instances-pivot";
const MODEL_ALIAS = "BaseWorkflowInstances";
const READ_FIELDS = ["id","status","start_type","started_by_type","created_at","updated_at"] as const;
const DEFAULT_WHERE = {};
const MAX_PAGE_SIZE = 1000;
const DEFAULT_PAGE_SIZE = 100;
const ALLOW_FILTER = true;
const ALLOW_SORT = false;
const OPERATION = {
  "id": "ops_workflow_instances-pivot",
  "method": "POST",
  "kind": "pivot",
  "pathPattern": "/api/ops/ops_workflow_instances/pivot",
  "enabled": true,
  "fields": {
    "read": [
      "id",
      "status",
      "start_type",
      "started_by_type",
      "created_at",
      "updated_at"
    ]
  },
  "query": {
    "allowFilter": true,
    "allowSort": false,
    "maxPageSize": 1000,
    "defaultPageSize": 100
  }
} as const;

export default async function handler(req: any, res: any) {
  const { Model: BaseWorkflowInstances, model, source, sequelize } = await resolvePublishedEdgeModel(EDGE_MODEL_ID);
  const result = await executePivot({
    spec: req.body,
    dataSource: source,
    policyContextKey: String(req.auth?.userId ?? 'anon'),
    allowedFields: new Set(resolveReadableAttributes(OPERATION, model) ?? []),
    ModelCtor: BaseWorkflowInstances,
    sequelize,
    hasRowFilter: Object.keys(DEFAULT_WHERE).length > 0,
    dialect: source.type,
    noCache: Boolean(req.body?.noCache) || req.query?.noCache === '1',
  });
  return res.json(result);
}
