import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  buildLogDetailFallback,
  mapLogViewerSettings,
  normalizeLogDetailItem,
  normalizeLogSummaryItem,
} from '../contracts/logs/mappers';
import type { LogDetailItem, LogSummaryItem, LogsListParams } from '../contracts/logs/types';
import { apiDelete, apiGet, apiPost, type ApiListResponse, type ApiMutationResponse } from '../client';
import { refusedError } from '../mutationErrorMessage';
import { RECORDS_LIST_QUERY_OPTIONS } from './recordsListQueryOptions';

type LogsListResponse = ApiListResponse & {
  items?: unknown[];
  totalCount?: number;
  archiveUnavailable?: boolean;
};

type LogDetailResponse = ApiMutationResponse & {
  item?: unknown;
};

const logsQueryKeys = {
  all: ['logs'] as const,
  list: (params: LogsListParams) => [...logsQueryKeys.all, 'list', params] as const,
  infinite: (params: LogsListParams) => [...logsQueryKeys.all, 'infinite', params] as const,
  viewerSettings: () => [...logsQueryKeys.all, 'viewer-settings'] as const,
};

async function fetchLogViewerSettings(): Promise<ReturnType<typeof mapLogViewerSettings>> {
  try {
    const { data, response } = await apiGet<Record<string, unknown>>('/api/settings');
    if (!response.ok) {
      return {};
    }
    return mapLogViewerSettings(data);
  } catch {
    return {};
  }
}

function appendLogsListLevel(searchParams: URLSearchParams, level: LogsListParams['level']) {
  if (!level) return;
  if (Array.isArray(level)) {
    for (const item of level) {
      const trimmed = item.trim();
      if (trimmed) searchParams.append('level', trimmed);
    }
    return;
  }
  const trimmed = level.trim();
  if (trimmed) searchParams.set('level', trimmed);
}

function appendLogsListParams(searchParams: URLSearchParams, params: LogsListParams) {
  searchParams.set('limit', String(params.limit));
  if (params.sortBy) searchParams.set('sortBy', params.sortBy);
  if (params.sortDir) searchParams.set('sortDir', params.sortDir);
  appendLogsListLevel(searchParams, params.level);
  if (params.actor?.trim()) searchParams.set('actor', params.actor.trim());
  if (params.context?.trim()) searchParams.set('context', params.context.trim());
  if (params.folder?.trim()) searchParams.set('folder', params.folder.trim());
  if (params.functionName?.trim()) searchParams.set('functionName', params.functionName.trim());
  if (params.key?.trim()) searchParams.set('key', params.key.trim());
  if (params.timestampFrom?.trim()) searchParams.set('timestampFrom', params.timestampFrom.trim());
  if (params.timestampTo?.trim()) searchParams.set('timestampTo', params.timestampTo.trim());
  if (params.duration?.trim()) searchParams.set('duration', params.duration.trim());
  if (params.callSuccess) searchParams.set('callSuccess', params.callSuccess);
  if (params.requestId?.trim()) searchParams.set('requestId', params.requestId.trim());
  if (params.includeArchived) searchParams.set('includeArchived', '1');
  if (params.offset != null && params.offset > 0) searchParams.set('offset', String(params.offset));
  if (params.beforeId != null && params.beforeId > 0) searchParams.set('beforeId', String(params.beforeId));
  if (params.where?.trim()) searchParams.set('where', params.where.trim());
}

export function buildLogsListSearchParams(params: LogsListParams): URLSearchParams {
  const searchParams = new URLSearchParams();
  appendLogsListParams(searchParams, params);
  return searchParams;
}

async function fetchLogsList(
  params: LogsListParams,
  signal?: AbortSignal,
): Promise<{ items: LogSummaryItem[]; totalCount: number; archiveUnavailable?: boolean }> {
  const searchParams = buildLogsListSearchParams(params);

  const { data, response } = await apiGet<LogsListResponse>(`/api/logs?${searchParams.toString()}`, { signal });

  if (!response.ok) {
    throw refusedError(data, `Unable to load logs (HTTP ${response.status}).`);
  }

  if (data && data.success === false) {
    throw refusedError(data, 'Unable to load logs.');
  }

  return {
    items: Array.isArray(data?.items)
      ? data.items.map((item) => normalizeLogSummaryItem(item))
      : [],
    totalCount: Number(data?.totalCount) || 0,
    archiveUnavailable: Boolean(data?.archiveUnavailable),
  };
}

export async function fetchLogDetail(id: number): Promise<LogDetailItem> {
  const { data, response } = await apiGet<LogDetailResponse>(`/api/logs/${id}`);

  try {
    const payload = data as LogDetailResponse & { error?: string };
    if (payload.success && payload.item) {
      return normalizeLogDetailItem(payload.item);
    }
    return buildLogDetailFallback(id, { error: payload.error, meta: data }, 'api');
  } catch (error) {
    return buildLogDetailFallback(id, { meta: error }, 'network');
  }
}

async function clearLogs(): Promise<void> {
  await apiDelete('/api/logs');
}

async function saveLoggingMethodConfigs(
  methodConfigs: Record<string, { enabled?: boolean }>,
): Promise<void> {
  const { data, response } = await apiPost<ApiMutationResponse>('/api/logs/config', { methodConfigs });
  if (!response.ok || data?.success === false) {
    throw refusedError(data, 'Failed to save logging method settings.');
  }
}

export function useLogViewerSettingsQuery() {
  return useQuery({
    queryKey: logsQueryKeys.viewerSettings(),
    queryFn: fetchLogViewerSettings,
    staleTime: 60_000,
  });
}

type LogsPagePosition = { beforeId?: number; offset?: number };

/**
 * Where the next page of the endless list starts, or undefined at the end. Newest-first pages
 * continue after the last id; any other order, and archived rows, continue by offset.
 */
export function nextLogsPagePosition(params: LogsListParams, pages: ReadonlyArray<{ items: LogSummaryItem[]; totalCount: number }>): LogsPagePosition | undefined {
  const lastPage = pages[pages.length - 1];
  const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
  if (!lastPage?.items.length || loaded >= (pages[0]?.totalCount ?? 0)) return undefined;
  const newestFirst = (!params.sortBy || params.sortBy === 'id') && params.sortDir !== 'asc' && !params.includeArchived;
  const lastId = lastPage.items[lastPage.items.length - 1]?.id;
  return newestFirst && typeof lastId === 'number' ? { beforeId: lastId } : { offset: loaded };
}

/** The endless list: each step reads only the next page. */
export function useLogsInfiniteQuery(params: LogsListParams, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: logsQueryKeys.infinite(params),
    queryFn: ({ pageParam, signal }) => fetchLogsList({ ...params, ...pageParam }, signal),
    initialPageParam: {} as LogsPagePosition,
    getNextPageParam: (_lastPage, pages) => nextLogsPagePosition(params, pages),
    enabled,
    staleTime: RECORDS_LIST_QUERY_OPTIONS.staleTime,
    gcTime: RECORDS_LIST_QUERY_OPTIONS.gcTime,
    refetchOnWindowFocus: RECORDS_LIST_QUERY_OPTIONS.refetchOnWindowFocus,
  });
}

export function useLogsListQuery(params: LogsListParams, enabled = true) {
  return useQuery({
    queryKey: logsQueryKeys.list(params),
    queryFn: ({ signal }) => fetchLogsList(params, signal),
    enabled,
    ...RECORDS_LIST_QUERY_OPTIONS,
  });
}

export function useClearLogsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: clearLogs,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: logsQueryKeys.all });
    },
  });
}
