import type { ComponentUsageHitKind } from './hit';

export type ComponentUsageCatalogEntry = {
  componentName: string;
  kind: ComponentUsageHitKind;
  lastHitAt: string | null;
  hitCount: number;
  hits30d: number;
  hits90d: number;
  hits365d: number;
};

export type ComponentUsageCatalogResponse = {
  success: true;
  entries: ComponentUsageCatalogEntry[];
};