import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { apiFetch, apiGet, apiPatch, apiPost, apiPut, formatApiErrorMessage, isApiError } from '../client';
import type {
  DbEnrichmentDocumentation,
  DbEnrichmentDomain,
  DbEnrichmentEstimate,
  DbEnrichmentExportFormat,
  DbEnrichmentKnowledgeLanguage,
  DbEnrichmentTranslationStatus,
  DbEnrichmentKnowledge,
  DbEnrichmentMetrics,
  DbEnrichmentObjectSummary,
  DbEnrichmentObjectType,
  DbEnrichmentQuestion,
  DbEnrichmentQuestionStatus,
  DbEnrichmentReviewQueue,
  DbEnrichmentReviewResult,
  DbEnrichmentRun,
  DbEnrichmentSettings,
  DbEnrichmentTerm,
  DbEnrichmentIndexStatus,
  DbEnrichmentSearchResult,
  EditDbEnrichmentDomainInput,
  EditDbEnrichmentItemInput,
  EditDbEnrichmentTermInput,
  MoveDbEnrichmentObjectInput,
  EstimateDbEnrichmentInput,
  RerunDbEnrichmentObjectInput,
  ReviewDbEnrichmentQuestionsInput,
  TriggerDbEnrichmentInput,
  DbEnrichmentQuerySuggestion,
  ApproveDbEnrichmentSuggestionInput,
} from '../contracts/db-enrichment';
import { verifiedQueriesQueryKeys } from './verifiedQueries';

type DbEnrichmentQuestionStatusFilter = DbEnrichmentQuestionStatus | 'all';

export const dbEnrichmentQueryKeys = {
  all: ['db-enrichment'] as const,
  runs: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'runs', dataSourceId] as const,
  metrics: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'metrics', dataSourceId] as const,
  questions: (dataSourceId: string, status: DbEnrichmentQuestionStatusFilter) => (
    [...dbEnrichmentQueryKeys.all, 'questions', dataSourceId, status] as const
  ),
  documentation: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'documentation', dataSourceId] as const,
  domains: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'domains', dataSourceId] as const,
  glossary: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'glossary', dataSourceId] as const,
  index: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'index', dataSourceId] as const,
  search: (dataSourceId: string, q: string) => [...dbEnrichmentQueryKeys.all, 'search', dataSourceId, q] as const,
  review: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'review', dataSourceId] as const,
  settings: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'settings', dataSourceId] as const,
  suggestions: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'query-suggestions', dataSourceId] as const,
  estimate: (input: EstimateDbEnrichmentInput) => [...dbEnrichmentQueryKeys.all, 'estimate', input.dataSourceId, input] as const,
  objects: (dataSourceId: string) => [...dbEnrichmentQueryKeys.all, 'objects', dataSourceId] as const,
  object: (dataSourceId: string, objectType: DbEnrichmentObjectType, objectName: string) => (
    [...dbEnrichmentQueryKeys.all, 'object', dataSourceId, objectType, objectName] as const
  ),
};

const unwrap = async <T,>(promise: ReturnType<typeof apiGet<{ success: boolean; error?: string } & T>>): Promise<T> => {
  const { data, response } = await promise;
  if (!response.ok || !data.success) {
    throw new Error(data.error || response.statusText || 'Request failed.');
  }
  return data;
};

export function useDbEnrichmentMetricsQuery(
  dataSourceId: string,
  options?: { enabled?: boolean; refetchInterval?: UseQueryOptions<DbEnrichmentMetrics>['refetchInterval'] },
) {
  return useQuery<DbEnrichmentMetrics>({
    queryKey: dbEnrichmentQueryKeys.metrics(dataSourceId),
    queryFn: async () => {
      const data = await unwrap<{ metrics: DbEnrichmentMetrics }>(
        apiGet(`/api/db-enrichment/metrics?dataSourceId=${encodeURIComponent(dataSourceId)}`),
      );
      return data.metrics;
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId),
    refetchInterval: options?.refetchInterval,
  });
}

export function useDbEnrichmentRunsQuery(
  dataSourceId: string,
  options?: { enabled?: boolean; refetchInterval?: UseQueryOptions<DbEnrichmentRun[]>['refetchInterval'] },
) {
  return useQuery<DbEnrichmentRun[]>({
    queryKey: dbEnrichmentQueryKeys.runs(dataSourceId),
    queryFn: async () => {
      const data = await unwrap<{ items: DbEnrichmentRun[] }>(
        apiGet(`/api/db-enrichment/runs?dataSourceId=${encodeURIComponent(dataSourceId)}`),
      );
      return data.items;
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId),
    refetchInterval: options?.refetchInterval,
  });
}

export function useDbEnrichmentQuestionsQuery(
  dataSourceId: string,
  status: DbEnrichmentQuestionStatusFilter,
  options?: { enabled?: boolean },
) {
  return useQuery<DbEnrichmentQuestion[]>({
    queryKey: dbEnrichmentQueryKeys.questions(dataSourceId, status),
    queryFn: async () => {
      const data = await unwrap<{ items: DbEnrichmentQuestion[] }>(
        apiGet(`/api/db-enrichment/questions?dataSourceId=${encodeURIComponent(dataSourceId)}&status=${status}`),
      );
      return data.items;
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId),
  });
}

export function useDbEnrichmentDocumentationQuery(
  dataSourceId: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: dbEnrichmentQueryKeys.documentation(dataSourceId),
    queryFn: async () => {
      const data = await unwrap<{ documentation: DbEnrichmentDocumentation }>(
        apiGet(`/api/db-enrichment/documentation?dataSourceId=${encodeURIComponent(dataSourceId)}`),
      );
      return data.documentation;
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId),
    staleTime: 30_000,
  });
}

export function useDbEnrichmentSettingsQuery(dataSourceId: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: dbEnrichmentQueryKeys.settings(dataSourceId),
    queryFn: async () => {
      const data = await unwrap<{ settings: DbEnrichmentSettings }>(
        apiGet(`/api/db-enrichment/settings?dataSourceId=${encodeURIComponent(dataSourceId)}`),
      );
      return data.settings;
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId),
  });
}

export function useSaveDbEnrichmentSettingsMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (settings: DbEnrichmentSettings) => {
      const { data, response } = await apiPut<{ success: boolean; settings?: DbEnrichmentSettings; error?: string }>(
        '/api/db-enrichment/settings',
        { dataSourceId, settings },
      );
      if (!response.ok || !data.success || !data.settings) {
        throw new Error(data.error || response.statusText || 'Failed to save the settings.');
      }
      return data.settings;
    },
    onSuccess: (settings) => {
      queryClient.setQueryData(dbEnrichmentQueryKeys.settings(dataSourceId), settings);
    },
  });
}

export function useDbEnrichmentObjectsQuery(dataSourceId: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: dbEnrichmentQueryKeys.objects(dataSourceId),
    queryFn: async () => {
      const data = await unwrap<{ items: DbEnrichmentObjectSummary[] }>(
        apiGet(`/api/db-enrichment/objects?dataSourceId=${encodeURIComponent(dataSourceId)}`),
      );
      return data.items;
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId),
  });
}

export function useDbEnrichmentObjectQuery(
  dataSourceId: string,
  objectType: DbEnrichmentObjectType | null,
  objectName: string | null,
) {
  return useQuery({
    queryKey: dbEnrichmentQueryKeys.object(dataSourceId, objectType ?? 'TABLE', objectName ?? ''),
    queryFn: async () => {
      const query = new URLSearchParams({ dataSourceId, objectType: objectType ?? '', objectName: objectName ?? '' });
      const data = await unwrap<{ item: DbEnrichmentKnowledge }>(apiGet(`/api/db-enrichment/objects/detail?${query.toString()}`));
      return data.item;
    },
    enabled: Boolean(dataSourceId && objectType && objectName),
  });
}

/** #112 Phase 4 — one export file from the server: its body, name and how many texts are not translated yet. */
export type DbEnrichmentExportFile = { blob: Blob; fileName: string; untranslated: number };

const exportFileName = (header: string | null, fallback: string): string => {
  const utf8 = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (utf8) {
    try {
      return decodeURIComponent(utf8);
    } catch {
      // Fall through to the plain name.
    }
  }
  return header?.match(/filename="([^"]+)"/i)?.[1] ?? fallback;
};

export const fetchDbEnrichmentExport = async (
  dataSourceId: string,
  format: DbEnrichmentExportFormat,
  language: DbEnrichmentKnowledgeLanguage,
): Promise<DbEnrichmentExportFile> => {
  const query = new URLSearchParams({ dataSourceId, format, language });
  const response = await apiFetch(`/api/db-enrichment/export?${query.toString()}`, { method: 'GET' });
  if (!response.ok) {
    let message = response.statusText || 'Export failed.';
    try {
      const body = await response.json() as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Not JSON.
    }
    throw new Error(message);
  }
  return {
    blob: await response.blob(),
    fileName: exportFileName(response.headers.get('Content-Disposition'), `documentation.${format === 'word' ? 'docx' : format === 'markdown' ? 'zip' : 'html'}`),
    untranslated: Number(response.headers.get('X-Untranslated-Count') ?? 0) || 0,
  };
};

/** Saves an export file through the browser. */
export const saveDbEnrichmentExportFile = (file: DbEnrichmentExportFile): void => {
  const url = URL.createObjectURL(file.blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.fileName;
  anchor.rel = 'noopener';
  anchor.click();
  URL.revokeObjectURL(url);
};

/** #112 Phase 4 — the HTML export as text, for the preview. */
export function useDbEnrichmentHtmlPreviewQuery(
  dataSourceId: string,
  language: DbEnrichmentKnowledgeLanguage | null,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: [...dbEnrichmentQueryKeys.documentation(dataSourceId), 'html', language] as const,
    queryFn: async () => {
      const file = await fetchDbEnrichmentExport(dataSourceId, 'html', language ?? 'en');
      return { html: await file.blob.text(), untranslated: file.untranslated };
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId) && Boolean(language),
    staleTime: 30_000,
  });
}

export function useDbEnrichmentTranslationStatusQuery(
  dataSourceId: string,
  language: DbEnrichmentKnowledgeLanguage | null,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: [...dbEnrichmentQueryKeys.documentation(dataSourceId), 'translation', language] as const,
    queryFn: async () => {
      const data = await unwrap<{ status: DbEnrichmentTranslationStatus }>(
        apiGet(`/api/db-enrichment/export/translation?dataSourceId=${encodeURIComponent(dataSourceId)}&language=${language ?? ''}`),
      );
      return data.status;
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId) && Boolean(language),
    staleTime: 10_000,
  });
}

export function useTranslateDbEnrichmentMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (language: DbEnrichmentKnowledgeLanguage) => {
      const { data, response } = await apiPost<{ success: boolean; runId?: number; jobId?: number; error?: string }>(
        '/api/db-enrichment/export/translate',
        { dataSourceId, language },
      );
      if (!response.ok || !data.success || !data.runId) {
        throw new Error(data.error || response.statusText || 'Failed to start the translation.');
      }
      return { runId: data.runId };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.runs(dataSourceId) });
    },
  });
}

export function useTriggerDbEnrichmentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: TriggerDbEnrichmentInput) => {
      const { data, response } = await apiPost<{ success: boolean; runId?: number; jobId?: number; error?: string }>(
        '/api/db-enrichment/runs',
        input,
      );
      if (!response.ok || !data.success) {
        throw new Error(data.error || response.statusText || 'Failed to start enrichment.');
      }
      return data;
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.runs(input.dataSourceId) });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.metrics(input.dataSourceId) });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.objects(input.dataSourceId) });
    },
  });
}

/** #112 Phase 2 — what a run would cost before it starts. */
export function useDbEnrichmentEstimateQuery(input: EstimateDbEnrichmentInput, options?: { enabled?: boolean }) {
  return useQuery<DbEnrichmentEstimate>({
    queryKey: dbEnrichmentQueryKeys.estimate(input),
    queryFn: async () => {
      const params = new URLSearchParams({ dataSourceId: input.dataSourceId });
      if (input.scope) params.set('scope', input.scope);
      if (input.mode) params.set('mode', input.mode);
      if (input.tables?.length) params.set('tables', input.tables.join(','));
      if (input.modelId) params.set('modelId', input.modelId);
      const { data, response } = await apiGet<{ success: boolean; estimate?: DbEnrichmentEstimate; error?: string }>(
        `/api/db-enrichment/estimate?${params.toString()}`,
      );
      if (!response.ok || !data.success || !data.estimate) {
        throw new Error(data.error || response.statusText || 'Request failed.');
      }
      return data.estimate;
    },
    enabled: (options?.enabled ?? true) && Boolean(input.dataSourceId),
    staleTime: 15_000,
  });
}

/** #112 Phase 2 — a paused run continues in a new run. */
/** #112 — stops a queued or running run; `cancelled` at once, or `stopping` until its next table or step. */
export function useStopDbEnrichmentRunMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (runId: number) => {
      const { data, response } = await apiPost<{ success: boolean; status?: 'cancelled' | 'stopping'; error?: string }>(
        `/api/db-enrichment/runs/${runId}/stop`,
        {},
      );
      if (!response.ok || !data.success || !data.status) {
        throw new Error(data.error || response.statusText || 'Request failed.');
      }
      return data.status;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.runs(dataSourceId) });
    },
  });
}

export function useResumeDbEnrichmentRunMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (runId: number) => {
      const { data, response } = await apiPost<{ success: boolean; runId?: number; error?: string }>(
        `/api/db-enrichment/runs/${runId}/resume`,
        {},
      );
      if (!response.ok || !data.success || !data.runId) {
        throw new Error(data.error || response.statusText || 'Request failed.');
      }
      return data.runId;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.runs(dataSourceId) });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.metrics(dataSourceId) });
    },
  });
}

/** #112 Phase 2 — a person writes or confirms one piece of knowledge from the Explorer. */
export function useEditDbEnrichmentItemMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Omit<EditDbEnrichmentItemInput, 'dataSourceId'>) => {
      const { data, response } = await apiPatch<{ success: boolean; item?: DbEnrichmentKnowledge; error?: string }>(
        '/api/db-enrichment/items',
        { ...input, dataSourceId },
      );
      if (!response.ok || !data.success || !data.item) {
        throw new Error(data.error || response.statusText || 'Request failed.');
      }
      return data.item;
    },
    onSuccess: (item) => {
      queryClient.setQueryData(dbEnrichmentQueryKeys.object(dataSourceId, item.objectType, item.objectName), item);
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.objects(dataSourceId) });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.metrics(dataSourceId) });
      void queryClient.invalidateQueries({ queryKey: [...dbEnrichmentQueryKeys.all, 'questions', dataSourceId] });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.documentation(dataSourceId) });
    },
  });
}

/** #112 Phase 2 — describe one object again in a run scoped to it. */
export function useRerunDbEnrichmentObjectMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Omit<RerunDbEnrichmentObjectInput, 'dataSourceId'>) => {
      const { data, response } = await apiPost<{ success: boolean; runId?: number; error?: string }>(
        '/api/db-enrichment/objects/rerun',
        { ...input, dataSourceId },
      );
      if (!response.ok || !data.success || !data.runId) {
        throw new Error(data.error || response.statusText || 'Request failed.');
      }
      return data.runId;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.runs(dataSourceId) });
    },
  });
}

export function useDraftDbEnrichmentQuestionMutation() {
  return useMutation({
    mutationFn: async ({ id, modelId }: { id: number; modelId?: string }) => {
      const { data, response } = await apiPost<{ success: boolean; draft?: string; error?: string }>(
        `/api/db-enrichment/questions/${id}/draft`,
        modelId ? { modelId } : {},
      );
      if (!response.ok || !data.success || typeof data.draft !== 'string') {
        throw new Error(data.error || response.statusText || 'Failed to generate a draft answer.');
      }
      return data.draft;
    },
  });
}

export function useAnswerDbEnrichmentQuestionMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, answer }: { id: number; answer: string }) => {
      const { data, response } = await apiPatch<{ success: boolean; error?: string }>(
        `/api/db-enrichment/questions/${id}`,
        { answer },
      );
      if (!response.ok || !data.success) {
        throw new Error(data.error || response.statusText || 'Failed to save the answer.');
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...dbEnrichmentQueryKeys.all, 'questions', dataSourceId] });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.metrics(dataSourceId) });
    },
  });
}

export function useDismissDbEnrichmentQuestionMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { data, response } = await apiPost<{ success: boolean; error?: string }>(
        `/api/db-enrichment/questions/${id}/dismiss`,
      );
      if (!response.ok || !data.success) {
        throw new Error(data.error || response.statusText || 'Failed to dismiss the question.');
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...dbEnrichmentQueryKeys.all, 'questions', dataSourceId] });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.metrics(dataSourceId) });
    },
  });
}

export const formatDbEnrichmentError = (error: unknown): string => (
  isApiError(error) ? formatApiErrorMessage(error) : (error instanceof Error ? error.message : 'Something went wrong.')
);

/** #112 Phase 3 — the review queue: open questions, the most worth a person's time first, similar ones grouped. */
export function useDbEnrichmentReviewQuery(dataSourceId: string, options?: { enabled?: boolean }) {
  return useQuery<DbEnrichmentReviewQueue>({
    queryKey: dbEnrichmentQueryKeys.review(dataSourceId),
    queryFn: async () => {
      const data = await unwrap<{ queue: DbEnrichmentReviewQueue }>(
        apiGet(`/api/db-enrichment/review?dataSourceId=${encodeURIComponent(dataSourceId)}`),
      );
      return data.queue;
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId),
  });
}

/** #112 Phase 3 — answer, confirm, try again, put out of scope or dismiss review questions. */
export function useReviewDbEnrichmentQuestionsMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Omit<ReviewDbEnrichmentQuestionsInput, 'dataSourceId'>) => {
      const { data, response } = await apiPost<{ success: boolean; result?: DbEnrichmentReviewResult; error?: string }>(
        '/api/db-enrichment/review',
        { ...input, dataSourceId },
      );
      if (!response.ok || !data.success || !data.result) {
        throw new Error(data.error || response.statusText || 'Request failed.');
      }
      return data.result;
    },
    onSuccess: (result, input) => {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.review(dataSourceId) });
      void queryClient.invalidateQueries({ queryKey: [...dbEnrichmentQueryKeys.all, 'questions', dataSourceId] });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.metrics(dataSourceId) });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.objects(dataSourceId) });
      void queryClient.invalidateQueries({ queryKey: [...dbEnrichmentQueryKeys.all, 'object', dataSourceId] });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.documentation(dataSourceId) });
      if (result.runId !== null || input.action === 'out-of-scope') {
        void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.runs(dataSourceId) });
        void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.settings(dataSourceId) });
      }
    },
  });
}

// #112 Phase 4c — business domains and the glossary.

const postOrThrow = async <T,>(
  request: Promise<{ data: { success: boolean; error?: string } & Partial<Record<string, unknown>>; response: Response }>,
  field: string,
): Promise<T> => {
  const { data, response } = await request;
  if (!response.ok || !data.success || data[field] === undefined) {
    throw new Error(data.error || response.statusText || 'Request failed.');
  }
  return data[field] as T;
};

export function useDbEnrichmentDomainsQuery(dataSourceId: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: dbEnrichmentQueryKeys.domains(dataSourceId),
    queryFn: async () => (await unwrap<{ domains: DbEnrichmentDomain[] }>(
      apiGet(`/api/db-enrichment/domains?dataSourceId=${encodeURIComponent(dataSourceId)}`),
    )).domains,
    enabled: Boolean(dataSourceId) && (options?.enabled ?? true),
  });
}

export function useDbEnrichmentGlossaryQuery(dataSourceId: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: dbEnrichmentQueryKeys.glossary(dataSourceId),
    queryFn: async () => (await unwrap<{ terms: DbEnrichmentTerm[] }>(
      apiGet(`/api/db-enrichment/glossary?dataSourceId=${encodeURIComponent(dataSourceId)}`),
    )).terms,
    enabled: Boolean(dataSourceId) && (options?.enabled ?? true),
  });
}

/** Domains and terms feed the exports, so a change refreshes them too. */
const invalidateOrganized = (queryClient: ReturnType<typeof useQueryClient>, dataSourceId: string): void => {
  void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.domains(dataSourceId) });
  void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.glossary(dataSourceId) });
  void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.documentation(dataSourceId) });
};

/** Name, describe, confirm or remove a domain. */
export function useEditDbEnrichmentDomainMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<EditDbEnrichmentDomainInput, 'dataSourceId'>) => postOrThrow<DbEnrichmentDomain>(
      apiPatch('/api/db-enrichment/domains', { ...input, dataSourceId }),
      'domain',
    ),
    onSuccess: () => invalidateOrganized(queryClient, dataSourceId),
  });
}

/** Put an object in another domain; it stays there through later runs. */
export function useMoveDbEnrichmentObjectMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<MoveDbEnrichmentObjectInput, 'dataSourceId'>) => postOrThrow<DbEnrichmentDomain>(
      apiPost('/api/db-enrichment/domains/move', { ...input, dataSourceId }),
      'domain',
    ),
    onSuccess: () => invalidateOrganized(queryClient, dataSourceId),
  });
}

/** Add, rewrite, confirm or remove a glossary term. */
export function useEditDbEnrichmentTermMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<EditDbEnrichmentTermInput, 'dataSourceId'>) => postOrThrow<DbEnrichmentTerm>(
      apiPost('/api/db-enrichment/glossary', { ...input, dataSourceId }),
      'term',
    ),
    onSuccess: () => invalidateOrganized(queryClient, dataSourceId),
  });
}

/** Group the objects into domains and gather the glossary again, in a background run. */
export function useOrganizeDbEnrichmentMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (modelId?: string) => postOrThrow<number>(
      apiPost('/api/db-enrichment/organize', { dataSourceId, ...(modelId ? { modelId } : {}) }),
      'runId',
    ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.runs(dataSourceId) });
    },
  });
}

/** #112 Phase 5 — the search index: its state (polled while the model downloads), a rebuild, and a search. */
export function useDbEnrichmentIndexStatusQuery(dataSourceId: string, options?: { enabled?: boolean; poll?: boolean }) {
  return useQuery({
    queryKey: dbEnrichmentQueryKeys.index(dataSourceId),
    queryFn: async () => (await unwrap<{ status: DbEnrichmentIndexStatus }>(
      apiGet(`/api/db-enrichment/index?dataSourceId=${encodeURIComponent(dataSourceId)}`),
    )).status,
    enabled: Boolean(dataSourceId) && (options?.enabled ?? true),
    refetchInterval: (query) => (options?.poll || query.state.data?.model.state === 'downloading' ? 2000 : false),
  });
}

export function useRebuildDbEnrichmentIndexMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => postOrThrow<number>(apiPost('/api/db-enrichment/index', { dataSourceId }), 'runId'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.runs(dataSourceId) });
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.index(dataSourceId) });
    },
  });
}

export function useDbEnrichmentSearchQuery(dataSourceId: string, q: string, options?: { enabled?: boolean }) {
  const query = q.trim();
  return useQuery({
    queryKey: dbEnrichmentQueryKeys.search(dataSourceId, query),
    queryFn: async () => unwrap<DbEnrichmentSearchResult>(
      apiGet(`/api/db-enrichment/search?dataSourceId=${encodeURIComponent(dataSourceId)}&q=${encodeURIComponent(query)}`),
    ),
    enabled: Boolean(dataSourceId) && query.length > 0 && (options?.enabled ?? true),
    staleTime: 60_000,
  });
}

/** #112 Phase 6c — verified-query suggestions from the query log that wait for review. */
export function useDbEnrichmentQuerySuggestionsQuery(dataSourceId: string, options?: { enabled?: boolean }) {
  return useQuery<DbEnrichmentQuerySuggestion[]>({
    queryKey: dbEnrichmentQueryKeys.suggestions(dataSourceId),
    queryFn: async () => {
      const data = await unwrap<{ suggestions: DbEnrichmentQuerySuggestion[] }>(
        apiGet(`/api/db-enrichment/query-suggestions?dataSourceId=${encodeURIComponent(dataSourceId)}`),
      );
      return data.suggestions;
    },
    enabled: (options?.enabled ?? true) && Boolean(dataSourceId),
  });
}

/** #112 Phase 6c — approve a suggestion (saves a verified query) or reject it. */
export function useReviewDbEnrichmentQuerySuggestionMutation(dataSourceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      input: { action: 'approve' } & Omit<ApproveDbEnrichmentSuggestionInput, 'dataSourceId'> | { action: 'reject'; id: number },
    ) => {
      const { action, ...body } = input;
      const { data, response } = await apiPost<{ success: boolean; error?: string }>(
        `/api/db-enrichment/query-suggestions/${action}`,
        { ...body, dataSourceId },
      );
      if (!response.ok || !data.success) {
        throw new Error(data.error || response.statusText || 'Request failed.');
      }
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: dbEnrichmentQueryKeys.suggestions(dataSourceId) });
      if (input.action === 'approve') void queryClient.invalidateQueries({ queryKey: verifiedQueriesQueryKeys.all });
    },
  });
}
