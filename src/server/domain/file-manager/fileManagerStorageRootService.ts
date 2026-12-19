import { randomUUID } from 'node:crypto';
import {
  ensureFileManagerStorageRootTable,
  getFileManagerStorageRootModel,
  type FileManagerStorageRootRow,
} from './fileManagerStorageRootSequelize';
import { normalizeFileManagerRelativePath, resolveFileManagerPath } from './pathScope';
import type { FileManagerStorageRoot } from '../../../shared/api/contracts/file-manager/types';

const toDto = (row: FileManagerStorageRootRow): FileManagerStorageRoot => ({
  id: row.id,
  slug: row.slug,
  label: row.label,
  relativePath: row.relativePath,
  sortOrder: row.sortOrder,
  enabled: row.enabled,
  note: row.note,
});

export async function listFileManagerStorageRoots(): Promise<FileManagerStorageRoot[]> {
  await ensureFileManagerStorageRootTable();
  const rows = await getFileManagerStorageRootModel().findAll({
    order: [['sortOrder', 'ASC'], ['label', 'ASC']],
  });
  return rows.map((row) => toDto(row.get({ plain: true })));
}

type StorageRootInput = {
  slug: string;
  label: string;
  relativePath: string;
  sortOrder?: number;
  enabled?: boolean;
  note?: string | null;
};

const validateStorageRootPath = (relativePath: string): string | null => {
  const normalized = normalizeFileManagerRelativePath(relativePath);
  const resolved = resolveFileManagerPath(normalized, 'workspace');
  return resolved.ok ? null : resolved.error;
};

export async function createFileManagerStorageRoot(
  input: StorageRootInput,
): Promise<{ ok: true; body: FileManagerStorageRoot } | { ok: false; status: number; error: string }> {
  await ensureFileManagerStorageRootTable();
  const slug = input.slug.trim();
  const label = input.label.trim();
  const relativePath = normalizeFileManagerRelativePath(input.relativePath);
  if (!slug || !label || !relativePath) {
    return { ok: false, status: 400, error: 'Slug, label, and relative path are required.' };
  }
  const pathError = validateStorageRootPath(relativePath);
  if (pathError) {
    return { ok: false, status: 400, error: pathError };
  }
  const now = new Date();
  try {
    const row = await getFileManagerStorageRootModel().create({
      id: randomUUID(),
      slug,
      label,
      relativePath,
      sortOrder: input.sortOrder ?? 0,
      enabled: input.enabled ?? true,
      note: input.note?.trim() || null,
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true, body: toDto(row.get({ plain: true })) };
  } catch {
    return { ok: false, status: 409, error: 'A storage root with that slug already exists.' };
  }
}

export async function updateFileManagerStorageRoot(
  id: string,
  input: StorageRootInput,
): Promise<{ ok: true; body: FileManagerStorageRoot } | { ok: false; status: number; error: string }> {
  await ensureFileManagerStorageRootTable();
  const model = getFileManagerStorageRootModel();
  const row = await model.findByPk(id);
  if (!row) {
    return { ok: false, status: 404, error: 'Storage root not found.' };
  }
  const relativePath = normalizeFileManagerRelativePath(input.relativePath);
  const pathError = validateStorageRootPath(relativePath);
  if (pathError) {
    return { ok: false, status: 400, error: pathError };
  }
  try {
    await row.update({
      slug: input.slug.trim(),
      label: input.label.trim(),
      relativePath,
      sortOrder: input.sortOrder ?? row.getDataValue('sortOrder'),
      enabled: input.enabled ?? row.getDataValue('enabled'),
      note: input.note?.trim() || null,
      updatedAt: new Date(),
    });
    return { ok: true, body: toDto(row.get({ plain: true })) };
  } catch {
    return { ok: false, status: 409, error: 'A storage root with that slug already exists.' };
  }
}

export async function deleteFileManagerStorageRoot(
  id: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  await ensureFileManagerStorageRootTable();
  const model = getFileManagerStorageRootModel();
  const row = await model.findByPk(id);
  if (!row) {
    return { ok: false, status: 404, error: 'Storage root not found.' };
  }
  const count = await model.count();
  if (count <= 1) {
    return { ok: false, status: 400, error: 'At least one storage root must remain.' };
  }
  await row.destroy();
  return { ok: true };
}