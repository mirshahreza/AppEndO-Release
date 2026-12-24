// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
  useCulture: () => ({ t: (key: string) => key, locale: 'en-US', calendar: 'gregory' }),
}));

const { documents, upload, remove, UploadError } = vi.hoisted(() => ({
  documents: [] as unknown[],
  upload: vi.fn(async (_input: unknown) => undefined),
  remove: vi.fn(async (_id: string) => undefined),
  UploadError: class extends Error { constructor(public status: number) { super(); } },
}));
vi.mock('../../../../shared/api/queries/documents', () => ({
  DocumentUploadError: UploadError,
  useDocumentsQuery: () => ({ data: documents, isLoading: false, isError: false }),
  useUploadDocumentMutation: () => ({ mutateAsync: upload, isPending: false }),
  useDeleteDocumentMutation: () => ({ mutateAsync: remove, isPending: false }),
}));
vi.mock('../../../../shared/api/queries/roles', () => ({ useRolesListQuery: () => ({ data: [{ id: 1, name: 'SALES' }] }) }));

import { MyDocumentsDialog } from '../MyDocumentsDialog';

// jsdom has no animations; the tab indicator asks for them.
Element.prototype.getAnimations = () => [];
afterEach(() => { cleanup(); documents.length = 0; upload.mockReset(); remove.mockReset(); });

const doc = (id: string, over = {}) => ({
  id, title: id, fileName: `${id}.docx`, scope: 'personal', isCut: false, canDelete: true, createdAt: '2026-12-23T00:00:00.000Z', url: `/api/documents/${id}/content`, ...over,
});
const fileFields = () => document.querySelectorAll('input[type="file"]');
const openOrganization = (): void => { fireEvent.click(screen.getByRole('tab', { name: 'endo.documents.organizationTab' })); };

describe('MyDocumentsDialog', () => {
  it('keeps own and organization documents apart; a user only reads the organization\'s', () => {
    documents.push(doc('mine'), doc('rules', { scope: 'organization', canDelete: false }));
    render(<MyDocumentsDialog open isAdmin={false} onClose={vi.fn()} />);
    expect(screen.getAllByTestId('document-row').map((row) => row.textContent)).toEqual([expect.stringContaining('mine')]);
    openOrganization();
    const rules = screen.getAllByTestId('document-row').at(-1)!;
    expect(rules.textContent).toContain('rules');
    expect(rules.querySelectorAll('button')).toHaveLength(1);
    // Only the open tab is there, and a user adds nothing to it.
    expect(fileFields()).toHaveLength(0);
  });

  it('adds a file and says in the user\'s language what is wrong with it', async () => {
    upload.mockRejectedValueOnce(new UploadError(422));
    render(<MyDocumentsDialog open isAdmin={false} onClose={vi.fn()} />);
    const file = new File(['x'], 'a.docx');
    fireEvent.change(fileFields()[0]!, { target: { files: [new File(['x'], 'a.png')] } });
    expect(screen.getByRole('alert').textContent).toBe('endo.documents.rejected');
    expect(upload).not.toHaveBeenCalled();
    fireEvent.change(fileFields()[0]!, { target: { files: [file] } });
    await waitFor(() => expect(upload).toHaveBeenCalled());
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'endo.documents.unreadable');
    expect(upload).toHaveBeenCalledWith({ file, scope: 'personal', roles: [] });
  });

  it('shows an admin who reads a document and lets them add one', () => {
    documents.push(doc('open', { scope: 'organization', roles: null }), doc('sales', { scope: 'organization', roles: ['SALES'] }));
    render(<MyDocumentsDialog open isAdmin onClose={vi.fn()} />);
    openOrganization();
    const rows = screen.getAllByTestId('document-row').map((row) => row.textContent);
    expect(rows[0]).toContain('endo.documents.everyone');
    expect(rows[1]).toContain('SALES');
    expect(fileFields()).toHaveLength(1);
  });

  it('deletes only after the user confirms', async () => {
    documents.push(doc('mine'));
    render(<MyDocumentsDialog open isAdmin={false} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'endo.documents.deleteNamed' }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'endo.documents.delete' }).at(-1)!);
    await waitFor(() => expect(remove).toHaveBeenCalledWith('mine'));
  });
});
