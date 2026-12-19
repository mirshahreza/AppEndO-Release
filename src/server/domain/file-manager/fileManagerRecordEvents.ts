import type { Request } from 'express';
import type { FileManagerScope } from '../../../shared/api/contracts/file-manager/types';
import type { FileManagerStorageRoot } from '../../../shared/api/contracts/file-manager/types';
import { emitRecordEventBestEffort } from '../record-events/emitRecordEvent';

export const FILE_MANAGER_ENTRY_SUBJECT_KIND = 'file_manager.entry';
export const FILE_MANAGER_STORAGE_ROOT_SUBJECT_KIND = 'base_file_manager_storage_roots';

type AuditRequest = Pick<Request, 'headers' | 'body' | 'ip' | 'httpVersion'> & {
  requestId?: string;
  auth?: { userId?: number | string };
  impersonatorId?: number;
};

export function emitFileManagerEntryDeleted(input: {
  scope: FileManagerScope;
  path: string;
  recursive: boolean;
  req?: AuditRequest;
}): void {
  void emitRecordEventBestEffort({
    subjectKind: FILE_MANAGER_ENTRY_SUBJECT_KIND,
    subjectId: `${input.scope}:${input.path}`,
    eventKind: 'deleted',
    source: 'patch',
    payload: { scope: input.scope, path: input.path, recursive: input.recursive },
    req: input.req,
  });
}

export function emitFileManagerStorageRootCreated(root: FileManagerStorageRoot, req?: AuditRequest): void {
  void emitRecordEventBestEffort({
    subjectKind: FILE_MANAGER_STORAGE_ROOT_SUBJECT_KIND,
    subjectId: root.id,
    eventKind: 'created',
    source: 'patch',
    toValue: { value: root },
    historyEnabled: true,
    req,
  });
}

export function emitFileManagerStorageRootUpdated(
  root: FileManagerStorageRoot,
  req?: AuditRequest,
): void {
  void emitRecordEventBestEffort({
    subjectKind: FILE_MANAGER_STORAGE_ROOT_SUBJECT_KIND,
    subjectId: root.id,
    eventKind: 'field.changed',
    source: 'patch',
    toValue: { value: root },
    historyEnabled: true,
    req,
  });
}

export function emitFileManagerStorageRootDeleted(id: string, req?: AuditRequest): void {
  void emitRecordEventBestEffort({
    subjectKind: FILE_MANAGER_STORAGE_ROOT_SUBJECT_KIND,
    subjectId: id,
    eventKind: 'deleted',
    source: 'patch',
    historyEnabled: true,
    req,
  });
}