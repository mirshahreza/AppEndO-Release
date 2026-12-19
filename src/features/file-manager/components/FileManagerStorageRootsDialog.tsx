import React, { useEffect, useState } from 'react';
import { Plus, Save, Trash2, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  UiInput,
} from '../../../shared/ui';
import type { FileManagerStorageRoot } from '../../../shared/api/contracts/file-manager/types';
import {
  useCreateFileManagerStorageRootMutation,
  useDeleteFileManagerStorageRootMutation,
  useUpdateFileManagerStorageRootMutation,
} from '../../../shared/api/queries/file-manager';
import type { FileManagerPageModel } from '../hooks/useFileManagerPage';

type RootDraft = {
  slug: string;
  label: string;
  relativePath: string;
  note: string;
};

const emptyDraft = (): RootDraft => ({
  slug: '',
  label: '',
  relativePath: '',
  note: '',
});

const toDraft = (root: FileManagerStorageRoot): RootDraft => ({
  slug: root.slug,
  label: root.label,
  relativePath: root.relativePath,
  note: root.note ?? '',
});

type FileManagerStorageRootsDialogProps = {
  page: FileManagerPageModel;
};

export const FileManagerStorageRootsDialog: React.FC<FileManagerStorageRootsDialogProps> = ({ page }) => {
  const t = useCultureT();
  const createMutation = useCreateFileManagerStorageRootMutation();
  const updateMutation = useUpdateFileManagerStorageRootMutation();
  const deleteMutation = useDeleteFileManagerStorageRootMutation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RootDraft>(emptyDraft);
  const [error, setError] = useState<string | null>(null);

  const roots = page.storageRoots;
  const open = page.storageRootsDialogOpen;

  useEffect(() => {
    if (!open) {
      return;
    }
    const first = roots[0];
    if (first) {
      setSelectedId(first.id);
      setDraft(toDraft(first));
    } else {
      setSelectedId(null);
      setDraft(emptyDraft());
    }
    setError(null);
  }, [open, roots]);

  const selectRoot = (root: FileManagerStorageRoot) => {
    setSelectedId(root.id);
    setDraft(toDraft(root));
    setError(null);
  };

  const handleAdd = () => {
    setSelectedId(null);
    setDraft(emptyDraft());
    setError(null);
  };

  const handleSave = async () => {
    setError(null);
    const body = {
      slug: draft.slug.trim(),
      label: draft.label.trim(),
      relativePath: draft.relativePath.trim(),
      note: draft.note.trim() || null,
    };
    try {
      if (selectedId) {
        await updateMutation.mutateAsync({ id: selectedId, body });
        page.showToast?.('success', 'Storage root saved.');
      } else {
        const created = await createMutation.mutateAsync(body);
        setSelectedId(created.id);
        setDraft(toDraft(created));
        page.showToast?.('success', 'Storage root created.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to save storage root.');
    }
  };

  const handleDelete = async () => {
    if (!selectedId) {
      return;
    }
    setError(null);
    try {
      await deleteMutation.mutateAsync(selectedId);
      page.showToast?.('success', 'Storage root deleted.');
      const remaining = roots.filter((root) => root.id !== selectedId);
      if (remaining[0]) {
        selectRoot(remaining[0]);
      } else {
        handleAdd();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to delete storage root.');
    }
  };

  if (!open) {
    return null;
  }

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <CreateEditModalShell
      size="md"
      title={t('fileManager.storageRoots.dialogTitle')}
      onClose={page.closeStorageRootsDialog}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={page.closeStorageRootsDialog}>
            <X className="h-3.5 w-3.5" />
            {t('fileManager.storageRoots.close')}
          </AppButton>
          {selectedId ? (
            <AppButton
              intent="destructive"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => { void handleDelete(); }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('fileManager.storageRoots.delete')}
            </AppButton>
          ) : null}
          <AppButton intent="utility" size="sm" onClick={handleAdd}>
            <Plus className="h-3.5 w-3.5" />
            {t('fileManager.storageRoots.add')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            disabled={isSaving || !draft.slug.trim() || !draft.label.trim() || !draft.relativePath.trim()}
            onClick={() => { void handleSave(); }}
          >
            <Save className="h-3.5 w-3.5" />
            {t('fileManager.storageRoots.save')}
          </AppButton>
        </>
      )}
    >
      <div className="flex gap-3">
        <ul className="w-40 shrink-0 space-y-1 border-e border-slate-200 pe-3">
          {roots.map((root) => (
            <li key={root.id}>
              <button
                type="button"
                className={`w-full rounded px-2 py-1 text-start text-xs ${
                  selectedId === root.id ? 'bg-sky-50 text-sky-900' : 'hover:bg-slate-50'
                }`}
                onClick={() => selectRoot(root)}
              >
                {root.label}
              </button>
            </li>
          ))}
        </ul>
        <div className="min-w-0 flex-1 space-y-3">
          <FormField label={t('fileManager.storageRoots.slug')} required>
            <UiInput
              size="sm"
              value={draft.slug}
              onChange={(event) => setDraft((prev) => ({ ...prev, slug: event.target.value }))}
              autoDir={false}
            />
          </FormField>
          <FormField label={t('fileManager.storageRoots.label')} required>
            <UiInput
              size="sm"
              value={draft.label}
              onChange={(event) => setDraft((prev) => ({ ...prev, label: event.target.value }))}
              autoDir={false}
            />
          </FormField>
          <FormField label={t('fileManager.storageRoots.path')} required invalid={Boolean(error)} error={error}>
            <UiInput
              size="sm"
              value={draft.relativePath}
              onChange={(event) => setDraft((prev) => ({ ...prev, relativePath: event.target.value }))}
              autoDir={false}
            />
          </FormField>
        </div>
      </div>
    </CreateEditModalShell>
  );
};