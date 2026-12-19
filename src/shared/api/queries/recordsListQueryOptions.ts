/** Records nav lists use a short stale window; mutations invalidate explicitly. */
export const RECORDS_LIST_QUERY_OPTIONS = {
  staleTime: 60_000,
  gcTime: 10 * 60_000,
  refetchOnMount: 'ifStale' as const,
  refetchOnWindowFocus: false,
};
