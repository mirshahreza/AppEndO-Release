import { apiFetch } from '../api/authSession';
import type {
  AssignFeedbackRequest,
  FeedbackAttachmentDto,
  FeedbackInboxBucket,
  FeedbackListResponse,
  FeedbackMineListQuery,
  FeedbackPageCommentsQuery,
  FeedbackTextToolLanguage,
  FeedbackTextToolsStatus,
  FeedbackTicketDetailDto,
  FeedbackTicketDto,
  FeedbackTranslationDto,
  FeedbackTriageDto,
  FeedbackWorkTextDto,
  PostFeedbackMessageRequest,
  PostFeedbackPageReplyRequest,
  SubmitFeedbackRequest,
  UpdateFeedbackStatusRequest,
} from '../api/contracts/feedback/types';
import { getFeedbackSessionKey } from '../lib/feedbackSessionKey';

type ApiErrorBody = { success: false; code: string; error: string };

export { getFeedbackSessionKey };

export class FeedbackApiError extends Error {
  code: string;

  constructor(body: ApiErrorBody) {
    super(body.error);
    this.name = 'FeedbackApiError';
    this.code = body.code;
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`/api/feedback${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'x-feedback-session': getFeedbackSessionKey(),
      ...(init?.headers ?? {}),
    },
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || body.success === false) {
    throw new FeedbackApiError(body as ApiErrorBody);
  }
  return body as T;
}

const postJson = <T>(path: string, payload: unknown): Promise<T> =>
  call<T>(path, { method: 'POST', body: JSON.stringify(payload) });

const patchJson = <T>(path: string, payload: unknown): Promise<T> =>
  call<T>(path, { method: 'PATCH', body: JSON.stringify(payload) });

export const feedbackApi = {
  submit: (payload: SubmitFeedbackRequest) =>
    postJson<{ ticket: FeedbackTicketDetailDto }>('/', payload),

  uploadAttachments: async (files: File[]): Promise<FeedbackAttachmentDto[]> => {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }
    const response = await apiFetch('/api/feedback/attachments', {
      method: 'POST',
      body: formData,
      headers: { 'x-feedback-session': getFeedbackSessionKey() },
    });
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok || body.success === false) {
      throw new FeedbackApiError(body as ApiErrorBody);
    }
    return (body.attachments as FeedbackAttachmentDto[]) ?? [];
  },

  listMine: (query: FeedbackMineListQuery | number = {}) => {
    const normalized: FeedbackMineListQuery = typeof query === 'number'
      ? { page: 1, pageSize: query }
      : query;
    const params = new URLSearchParams();
    params.set('page', String(Math.max(normalized.page ?? 1, 1)));
    params.set('pageSize', String(normalized.pageSize ?? 20));
    if (normalized.search?.trim()) {
      params.set('search', normalized.search.trim());
    }
    if (normalized.status) {
      params.set('status', normalized.status);
    }
    if (normalized.subjectId?.trim()) {
      params.set('subjectId', normalized.subjectId.trim());
    }
    return call<FeedbackListResponse>(`/mine?${params.toString()}`);
  },

  getMine: (id: string) =>
    call<{ ticket: FeedbackTicketDetailDto }>(`/mine/${id}`),

  postMineMessage: (id: string, payload: PostFeedbackMessageRequest) =>
    postJson<{ ticket: FeedbackTicketDetailDto }>(`/mine/${id}/messages`, payload),

  markMineRead: (id: string) =>
    postJson<{ success: true }>(`/mine/${id}/mark-read`, {}),

  listInbox: (bucket: FeedbackInboxBucket, options: {
    limit?: number;
    pageKey?: string;
    status?: string;
    priority?: string;
    search?: string;
  } = {}) => {
    const params = new URLSearchParams();
    params.set('bucket', bucket);
    params.set('limit', String(options.limit ?? 50));
    if (options.pageKey) params.set('pageKey', options.pageKey);
    if (options.status) params.set('status', options.status);
    if (options.priority) params.set('priority', options.priority);
    if (options.search) params.set('search', options.search);
    return call<{ items: FeedbackTicketDto[]; total: number }>(`/inbox?${params.toString()}`);
  },

  listPageComments: (query: FeedbackPageCommentsQuery) => {
    const params = new URLSearchParams();
    if (query.pageKey?.trim()) params.set('pageKey', query.pageKey.trim());
    if (query.surfaceKey) params.set('surfaceKey', query.surfaceKey);
    params.set('limit', String(query.limit ?? 30));
    if (query.offset != null && query.offset > 0) params.set('offset', String(query.offset));
    return call<{ items: FeedbackTicketDto[]; total: number }>(`/page-comments?${params.toString()}`);
  },

  getPageComment: (id: string) =>
    call<{ ticket: FeedbackTicketDetailDto }>(`/page-comments/${id}`),

  postPageReply: (id: string, payload: PostFeedbackPageReplyRequest) =>
    postJson<{ ticket: FeedbackTicketDetailDto }>(`/page-comments/${id}/replies`, payload),

  setPageVote: (id: string, voted: boolean) =>
    call<{ ticket: FeedbackTicketDetailDto }>(`/page-comments/${id}/vote`, { method: voted ? 'PUT' : 'DELETE' }),

  getAccess: () => call<{ capabilities: import('../api/contracts/feedback/types').FeedbackCapabilities }>('/access'),

  get: (id: string) =>
    call<{ ticket: FeedbackTicketDetailDto }>(`/${id}`),

  postMessage: (id: string, payload: PostFeedbackMessageRequest) =>
    postJson<{ ticket: FeedbackTicketDetailDto }>(`/${id}/messages`, payload),

  claim: (id: string) =>
    postJson<{ ticket: FeedbackTicketDto }>(`/${id}/claim`, {}),

  assign: (id: string, payload: AssignFeedbackRequest) =>
    patchJson<{ ticket: FeedbackTicketDto }>(`/${id}/assign`, payload),

  updateStatus: (id: string, payload: UpdateFeedbackStatusRequest) =>
    patchJson<{ ticket: FeedbackTicketDetailDto }>(`/${id}/status`, payload),

  getTextToolsStatus: () =>
    call<{ status: FeedbackTextToolsStatus }>('/text-tools/status'),

  translate: (id: string, language: FeedbackTextToolLanguage) =>
    postJson<{ translation: FeedbackTranslationDto }>(`/${id}/text-tools/translate`, { language }),

  prepareWorkText: (id: string) =>
    postJson<{ workText: FeedbackWorkTextDto }>(`/${id}/text-tools/work-text`, {}),

  suggestTriage: (id: string) =>
    postJson<{ triage: FeedbackTriageDto }>(`/${id}/text-tools/triage`, {}),
};
