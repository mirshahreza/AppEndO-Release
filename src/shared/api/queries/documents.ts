import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../authSession';
import { apiDelete, apiGet } from '../client';
import type { DocumentRecord, DocumentScope } from '../contracts/documents/types';
import { unwrap } from './myGrants';

/** #203 — documents the signed-in user may read: their own and the organization's. */

const documentsQueryKeys = { all: ['documents'] as const, list: () => [...documentsQueryKeys.all, 'list'] as const };

export function useDocumentsQuery() {
  return useQuery({
    queryKey: documentsQueryKeys.list(),
    queryFn: async () => (await unwrap<{ items: DocumentRecord[] }>(apiGet('/api/documents'))).items,
  });
}

export type DocumentUpload = { file: File; scope: DocumentScope; /** Empty: everyone signed in. */ roles: string[] };

/** Carries the status, so the dialog can say in the user's language what is wrong with the file. */
export class DocumentUploadError extends Error {
  constructor(public readonly status: number) {
    super(`The upload was refused (HTTP ${status}).`);
  }
}

export function useUploadDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, scope, roles }: DocumentUpload) => {
      const body = new FormData();
      body.append('scope', scope);
      if (roles.length > 0) body.append('roles', JSON.stringify(roles));
      body.append('file', file);
      const response = await apiFetch('/api/documents/upload', { method: 'POST', body });
      if (!response.ok) throw new DocumentUploadError(response.status);
    },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: documentsQueryKeys.all }); },
  });
}

export function useDeleteDocumentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { await unwrap<object>(apiDelete(`/api/documents/${id}`)); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: documentsQueryKeys.all }); },
  });
}
