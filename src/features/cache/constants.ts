export { DEFAULT_GRID_PAGE_SIZE as DEFAULT_PAGE_SIZE } from '../../shared/lib/gridPagingConstants';

export const CACHE_SORT_OPTIONS = [
  { value: 'cacheKey', labelKey: 'cacheKey' },
  { value: 'sizeBytes', labelKey: 'size' },
  { value: 'hitCount', labelKey: 'hits' },
  { value: 'createdAt', labelKey: 'created' },
] as const;

type CacheSortField = (typeof CACHE_SORT_OPTIONS)[number]['value'];

export const CACHE_SORT_FIELDS = CACHE_SORT_OPTIONS.map((option) => option.value);

export const CACHE_METRIC_COLUMN_WIDTH = 100;
