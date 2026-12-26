import { promises as fsp } from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { packZip } from '../../../core/archive/packZip';
import type { FileManagerScope } from '../../../shared/api/contracts/file-manager/types';
import {
  isFileManagerHiddenEntryName,
  resolveFileManagerPath,
} from './pathScope';

export const FILE_MANAGER_ARCHIVE_MAX_ENTRIES = 200;
export const FILE_MANAGER_ARCHIVE_MAX_BYTES = 50 * 1024 * 1024;

type ArchiveOk = { ok: true; buffer: Buffer; downloadName: string };
type ArchiveErr = { ok: false; status: number; error: string };

type ArchiveAdd = { zipEntryPath: string; absolutePath: string };

const sanitizeZipEntryName = (name: string): string => name.replace(/\\/g, '/').replace(/^\/+/, '');

async function collectFromDirectory(
  absoluteDir: string,
  relativeDir: string,
  adds: ArchiveAdd[],
  state: { entryCount: number; totalBytes: number },
): Promise<ArchiveErr | null> {
  let dirents;
  try {
    dirents = await fsp.readdir(absoluteDir, { withFileTypes: true });
  } catch {
    return { ok: false, status: 404, error: 'Path not found.' };
  }

  for (const dirent of dirents) {
    if (isFileManagerHiddenEntryName(dirent.name)) {
      continue;
    }
    const relativePath = relativeDir ? `${relativeDir}/${dirent.name}` : dirent.name;
    const absolutePath = path.join(absoluteDir, dirent.name);
    if (dirent.isDirectory()) {
      const nested = await collectFromDirectory(absolutePath, relativePath, adds, state);
      if (nested) {
        return nested;
      }
      continue;
    }
    if (!dirent.isFile()) {
      continue;
    }
    state.entryCount += 1;
    if (state.entryCount > FILE_MANAGER_ARCHIVE_MAX_ENTRIES) {
      return { ok: false, status: 400, error: 'Archive exceeds the maximum number of files.' };
    }
  const stat = await fsp.stat(absolutePath);
    state.totalBytes += stat.size;
    if (state.totalBytes > FILE_MANAGER_ARCHIVE_MAX_BYTES) {
      return { ok: false, status: 400, error: 'Archive exceeds the maximum total size.' };
    }
    adds.push({ zipEntryPath: sanitizeZipEntryName(relativePath), absolutePath });
  }
  return null;
}

export async function buildFileManagerArchiveBuffer(
  relativePaths: string[],
  scope: FileManagerScope,
): Promise<ArchiveOk | ArchiveErr> {
  const trimmedPaths = [...new Set(
    relativePaths.map((value) => value.trim()).filter(Boolean),
  )];
  if (!trimmedPaths.length) {
    return { ok: false, status: 400, error: 'At least one path is required.' };
  }

  const adds: ArchiveAdd[] = [];
  const state = { entryCount: 0, totalBytes: 0 };

  for (const relativePath of trimmedPaths) {
    const resolved = resolveFileManagerPath(relativePath, scope);
    if (resolved.ok === false) {
      return { ok: false, status: 400, error: resolved.error };
    }
    if (!await fsp.access(resolved.absolutePath).then(() => true).catch(() => false)) {
      return { ok: false, status: 404, error: 'Path not found.' };
    }
    const stat = await fsp.stat(resolved.absolutePath);
    if (stat.isFile()) {
      state.entryCount += 1;
      state.totalBytes += stat.size;
      if (state.entryCount > FILE_MANAGER_ARCHIVE_MAX_ENTRIES) {
        return { ok: false, status: 400, error: 'Archive exceeds the maximum number of files.' };
      }
      if (state.totalBytes > FILE_MANAGER_ARCHIVE_MAX_BYTES) {
        return { ok: false, status: 400, error: 'Archive exceeds the maximum total size.' };
      }
      const name = sanitizeZipEntryName(resolved.relativePath.split('/').pop() ?? 'file');
      adds.push({ zipEntryPath: name, absolutePath: resolved.absolutePath });
      continue;
    }
    if (stat.isDirectory()) {
      const nested = await collectFromDirectory(
        resolved.absolutePath,
        sanitizeZipEntryName(resolved.relativePath.split('/').pop() ?? 'folder'),
        adds,
        state,
      );
      if (nested) {
        return nested;
      }
      continue;
    }
    return { ok: false, status: 400, error: 'Path is not a file or folder.' };
  }

  if (!adds.length) {
    return { ok: false, status: 400, error: 'Nothing to include in the archive.' };
  }

  const zip = new AdmZip();
  for (const add of adds) {
    // The stat keeps the file's time and permissions.
    zip.addFile(add.zipEntryPath, await fsp.readFile(add.absolutePath), '', await fsp.stat(add.absolutePath) as never);
  }

  const first = trimmedPaths[0]!;
  const baseName = sanitizeZipEntryName(first.split('/').pop() ?? 'download');
  const downloadName = trimmedPaths.length === 1
    ? `${baseName}.zip`
    : 'file-manager-selection.zip';

  return { ok: true, buffer: await packZip(zip), downloadName };
}