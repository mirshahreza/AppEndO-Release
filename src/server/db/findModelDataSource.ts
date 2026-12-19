import { OPS_EDGE_MODEL_DATA_SOURCE_ID } from '../../core/runtime/runtimePaths';

/**
 * The data source an Edge model points at. Committed platform models (the em_ops_* Ops Insights
 * models) use the machine-neutral id `ds_ops_default`, which means "this instance's default
 * data source", so the tracked files are the same on every machine and are not rewritten with
 * a local data source id on each boot.
 */
export const findModelDataSource = <T extends { id: string; isDefault?: boolean }>(
  sources: readonly T[],
  dataSourceId: string,
): T | undefined => (
  sources.find((item) => item.id === dataSourceId)
  ?? (dataSourceId === OPS_EDGE_MODEL_DATA_SOURCE_ID ? sources.find((item) => item.isDefault) : undefined)
);
