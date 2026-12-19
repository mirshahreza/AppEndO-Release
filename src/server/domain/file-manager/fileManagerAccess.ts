import type { FileManagerScope } from '../../../shared/api/contracts/file-manager/types';

export const FILE_MANAGER_PROJECT_SCOPE_FORBIDDEN_ERROR = (
  'Project root scope requires an administrator role for write operations.'
);

export const assertFileManagerMutationScope = (
  scope: FileManagerScope,
  isAdmin: boolean,
): string | null => {
  if (scope === 'project' && !isAdmin) {
    return FILE_MANAGER_PROJECT_SCOPE_FORBIDDEN_ERROR;
  }
  return null;
};