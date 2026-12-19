import { formatDisplayDateYmd } from '../../../shared/lib/gridDateFormat';

/** Enrichment date: `YYYY-MM-DD` from an ISO timestamp. */
export const formatEnrichedAtDate = (value?: string | null): string => {
  if (!value?.trim()) return '';
  return formatDisplayDateYmd(value, '');
};
