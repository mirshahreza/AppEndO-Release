import { promises as fsp } from 'node:fs';
import type { FileManagerEntryKind, FileManagerScope } from '../../../shared/api/contracts/file-manager/types';
import {
  ensureFileManagerWorkspaceDirectory,
  FILE_MANAGER_WORKSPACE_DIR,
  isFileManagerHiddenEntryName,
  resolveFileManagerPath,
} from './pathScope';

export const FILE_MANAGER_SEARCH_MAX_RESULTS = 100;
export const FILE_MANAGER_SEARCH_MAX_VISITED_DIRS = 400;

export type FileManagerSearchHit = {
  path: string;
  name: string;
  kind: FileManagerEntryKind;
};

export type FileManagerSearchOutcome = {
  results: FileManagerSearchHit[];
  truncated: boolean;
};

const scopeListRoot = (scope: FileManagerScope): string => (
  scope === 'workspace' ? FILE_MANAGER_WORKSPACE_DIR : ''
);

const nameMatchesQuery = (name: string, query: string): boolean => (
  name.toLowerCase().includes(query.toLowerCase())
);

export async function searchFileManagerEntries(
  query: string,
  scope: FileManagerScope,
  options?: { maxResults?: number; maxVisitedDirs?: number },
): Promise<FileManagerSearchOutcome> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { results: [], truncated: false };
  }

  ensureFileManagerWorkspaceDirectory();
  const listRoot = scopeListRoot(scope);
  const rootResolved = resolveFileManagerPath(listRoot, scope);
  if (rootResolved.ok === false) {
    return { results: [], truncated: false };
  }

  const maxResults = options?.maxResults ?? FILE_MANAGER_SEARCH_MAX_RESULTS;
  const maxVisitedDirs = options?.maxVisitedDirs ?? FILE_MANAGER_SEARCH_MAX_VISITED_DIRS;
  const results: FileManagerSearchHit[] = [];
  const queue: Array<{ absoluteDir: string; relativeDir: string }> = [
    { absoluteDir: rootResolved.absolutePath, relativeDir: rootResolved.relativePath },
  ];
  let visitedDirs = 0;
  let truncated = false;

  while (queue.length > 0 && results.length < maxResults) {
    const current = queue.shift()!;
    visitedDirs += 1;
    if (visitedDirs > maxVisitedDirs) {
      truncated = true;
      break;
    }

    let dirents;
    try {
      dirents = await fsp.readdir(current.absoluteDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const dirent of dirents) {
      if (results.length >= maxResults) {
        truncated = true;
        break;
      }
      if (isFileManagerHiddenEntryName(dirent.name)) {
        continue;
      }

      const relativePath = current.relativeDir
        ? `${current.relativeDir}/${dirent.name}`
        : dirent.name;
      const resolved = resolveFileManagerPath(relativePath, scope);
      if (resolved.ok === false) {
        continue;
      }

      const kind: FileManagerEntryKind = dirent.isDirectory() ? 'directory' : 'file';
      if (nameMatchesQuery(dirent.name, trimmed)) {
        results.push({
          path: resolved.relativePath,
          name: dirent.name,
          kind,
        });
      }

      if (dirent.isDirectory()) {
        queue.push({
          absoluteDir: resolved.absolutePath,
          relativeDir: resolved.relativePath,
        });
      }
    }
  }

  if (queue.length > 0 && results.length >= maxResults) {
    truncated = true;
  }

  results.sort((left, right) => {
    if (left.kind !== right.kind) {
      return left.kind === 'directory' ? -1 : 1;
    }
    return left.path.localeCompare(right.path, undefined, { sensitivity: 'base' });
  });

  return { results, truncated };
}