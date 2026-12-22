// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { FileManagerStorageRoot } from '../../../shared/api/contracts/file-manager/types';
import type { FileManagerPageModel } from '../hooks/useFileManagerPage';
import { FileManagerStorageRootsDialog } from '../components/FileManagerStorageRootsDialog';

const deletion = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));

vi.mock('../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/culture/CultureContext')>()),
  useOptionalCultureT: () => (key: string) => key,
}));

vi.mock('../../../shared/api/queries/file-manager', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/api/queries/file-manager')>()),
  useCreateFileManagerStorageRootMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateFileManagerStorageRootMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteFileManagerStorageRootMutation: () => deletion,
}));

const root = (id: string, label: string): FileManagerStorageRoot => ({
  id, slug: id, label, relativePath: `storage/${id}`, sortOrder: 1, enabled: true, note: null,
} as FileManagerStorageRoot);

const dialog = (storageRoots: FileManagerStorageRoot[]) => (
  <FileManagerStorageRootsDialog
    page={{
      storageRootsDialogOpen: true,
      closeStorageRootsDialog: vi.fn(),
      showToast: vi.fn(),
      storageRoots,
    } as unknown as FileManagerPageModel}
  />
);

const ROOTS = [root('media', 'Sample media'), root('docs', 'Sample documents')];
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');
const openConfirm = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Sample documents' }));
  fireEvent.click(screen.getByRole('button', { name: 'fileManager.storageRoots.deleteRoot' }));
  return within(screen.getByRole('alertdialog'));
};

describe('FileManagerStorageRootsDialog', () => {
  afterEach(cleanup);

  beforeEach(() => {
    deletion.mutateAsync.mockReset().mockResolvedValue(undefined);
    deletion.isPending = false;
  });

  it('asks before deleting, names the root and starts on Cancel', () => {
    render(dialog(ROOTS));
    const confirm = openConfirm();
    expect(deletion.mutateAsync).not.toHaveBeenCalled();
    expect(confirm.getByText('Sample documents')).toBeTruthy();
    const cancel = confirm.getByRole('button', { name: 'actions.cancel' });
    expect(document.activeElement).toBe(cancel);
    fireEvent.click(cancel);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(deletion.mutateAsync).not.toHaveBeenCalled();
  });

  it('deletes the selected root after confirming', async () => {
    render(dialog(ROOTS));
    fireEvent.click(openConfirm().getByRole('button', { name: 'fileManager.storageRoots.deleteRoot' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(deletion.mutateAsync).toHaveBeenCalledExactlyOnceWith('docs');
    expect(pressed('Sample media')).toBe('true');
  });

  it('keeps the confirm open with the error when deleting fails', async () => {
    deletion.mutateAsync.mockRejectedValue(new Error('refused'));
    render(dialog(ROOTS));
    const confirm = openConfirm();
    fireEvent.click(confirm.getByRole('button', { name: 'fileManager.storageRoots.deleteRoot' }));
    expect(await confirm.findByRole('alert')).toBeTruthy();
    expect(pressed('Sample documents')).toBe('true');
  });

  it('locks the confirm while the request runs', () => {
    const view = render(dialog(ROOTS));
    openConfirm();
    deletion.isPending = true;
    view.rerender(dialog(ROOTS));
    const confirm = within(screen.getByRole('alertdialog'));
    expect(confirm.getByRole('button', { name: 'actions.deleting' })).toHaveProperty('disabled', true);
    expect(confirm.getByRole('button', { name: 'actions.cancel' })).toHaveProperty('disabled', true);
  });

  it('keeps the selection and unsaved edits after a refetch', () => {
    const view = render(dialog(ROOTS));
    expect(pressed('Sample media')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Sample documents' }));
    fireEvent.change(screen.getByDisplayValue('storage/docs'), { target: { value: 'storage/new' } });
    view.rerender(dialog(ROOTS.map((entry) => ({ ...entry }))));
    expect(pressed('Sample documents')).toBe('true');
    expect(screen.getByDisplayValue('storage/new')).toBeTruthy();
  });

  it('selects the first root when the list arrives after opening', () => {
    const view = render(dialog([]));
    view.rerender(dialog(ROOTS));
    expect(pressed('Sample media')).toBe('true');
  });
});
