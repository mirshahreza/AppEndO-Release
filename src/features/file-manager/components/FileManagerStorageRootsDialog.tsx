import React, { useEffect, useRef, useState } from 'react';
import { HardDrive, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  ConfirmDialogShell,
  CreateEditModalShell,
  DestructiveConfirmBody,
  FormField,
  NativeButton,
  UiInput,
} from '../../../shared/ui';
import type { FileManagerStorageRoot } from '../../../shared/api/contracts/file-manager/types';
import {
  useCreateFileManagerStorageRootMutation,
  useDeleteFileManagerStorageRootMutation,
  useUpdateFileManagerStorageRootMutation,
} from '../../../shared/api/queries/file-manager';
import type { FileManagerPageModel } from '../hooks/useFileManagerPage';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { cn } from '../../../lib/utils';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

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
  const t = useOptionalCultureT();
  const createMutation = useCreateFileManagerStorageRootMutation();
  const updateMutation = useUpdateFileManagerStorageRootMutation();
  const deleteMutation = useDeleteFileManagerStorageRootMutation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RootDraft>(emptyDraft);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FileManagerStorageRoot | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  /** True from opening until a root is picked or the operator starts a new one. */
  const awaitsFirstRootRef = useRef(false);

  const roots = page.storageRoots;
  const open = page.storageRootsDialogOpen;

  useEffect(() => {
    if (!open) {
      return;
    }
    awaitsFirstRootRef.current = true;
    setSelectedId(null);
    setDraft(emptyDraft());
    setError(null);
    setDeleteTarget(null);
  }, [open]);

  // Only the first list after opening picks a root: a later refetch keeps the selection and unsaved edits.
  useEffect(() => {
    const first = roots[0];
    if (!open || !first || !awaitsFirstRootRef.current) {
      return;
    }
    awaitsFirstRootRef.current = false;
    setSelectedId(first.id);
    setDraft(toDraft(first));
  }, [open, roots]);

  const editDraft = (patch: Partial<RootDraft>) => {
    awaitsFirstRootRef.current = false;
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const selectRoot = (root: FileManagerStorageRoot) => {
    awaitsFirstRootRef.current = false;
    setSelectedId(root.id);
    setDraft(toDraft(root));
    setError(null);
  };

  const handleAdd = () => {
    awaitsFirstRootRef.current = false;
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
        page.showToast?.('success', t('fileManager.storageRoots.saved'));
      } else {
        const created = await createMutation.mutateAsync(body);
        setSelectedId(created.id);
        setDraft(toDraft(created));
        page.showToast?.('success', t('fileManager.storageRoots.created'));
      }
    } catch (cause) {
      setError(formatDeleteErrorMessage(cause, t, 'fileManager.storageRoots.saveFailed'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleteMutation.isPending) {
      return;
    }
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      page.showToast?.('success', t('fileManager.storageRoots.deleted'));
      const remaining = roots.filter((root) => root.id !== deleteTarget.id);
      if (remaining[0]) {
        selectRoot(remaining[0]);
      } else {
        handleAdd();
      }
    } catch (cause) {
      setDeleteError(formatDeleteErrorMessage(cause, t, 'fileManager.storageRoots.deleteFailed'));
    }
  };

  if (!open) {
    return null;
  }

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const isDeleting = deleteMutation.isPending;
  const busy = isSaving || isDeleting;
  const selectedRoot = roots.find((root) => root.id === selectedId) ?? null;

  return (
    <>
    <CreateEditModalShell
      size="lg"
      closeOnEscape={!busy && !deleteTarget}
      ariaLabel={t('fileManager.storageRoots.dialogTitle')}
      title={(
        <span className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 shrink-0 text-sky-600" />
          {t('fileManager.storageRoots.dialogTitle')}
        </span>
      )}
      onClose={busy ? () => undefined : page.closeStorageRootsDialog}
      footer={(
        <>
          <div className="me-auto flex items-center gap-2">
            <AppButton intent="utility" size="sm" disabled={busy} onClick={handleAdd}>
              <Plus className="h-3.5 w-3.5" />
              {t('fileManager.storageRoots.add')}
            </AppButton>
            {selectedRoot ? (
              <AppButton
                intent="destructive-soft"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setDeleteError(null);
                  setDeleteTarget(selectedRoot);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('fileManager.storageRoots.deleteRoot')}
              </AppButton>
            ) : null}
          </div>
          <AppButton intent="cancel" size="sm" disabled={busy} onClick={page.closeStorageRootsDialog}>
            <X className="h-3.5 w-3.5" />
            {t('fileManager.storageRoots.close')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            disabled={busy || !draft.slug.trim() || !draft.label.trim() || !draft.relativePath.trim()}
            onClick={() => { void handleSave(); }}
          >
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {isSaving ? t('actions.saving') : t('fileManager.storageRoots.save')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <ul className={cn('max-h-40 shrink-0 space-y-1 overflow-y-auto border-b pb-3 sm:max-h-none sm:w-40 sm:border-b-0 sm:border-e sm:pb-0 sm:pe-3', BORDER_DEFAULT_CLASS)}>
          {roots.length === 0 ? (
            <li className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('fileManager.storageRoots.empty')}</li>
          ) : null}
          {roots.map((root) => (
            <li key={root.id}>
              <NativeButton
                aria-pressed={selectedId === root.id}
                disabled={busy}
                className={cn(
                  'w-full truncate rounded-md px-2 py-1.5 text-start text-sm',
                  selectedId === root.id ? 'bg-indigo-50 text-indigo-900' : cn('hover:bg-slate-50', TEXT_DEFAULT_CLASS),
                )}
                onClick={() => selectRoot(root)}
              >
                <bdi>{root.label}</bdi>
              </NativeButton>
            </li>
          ))}
        </ul>
        <div className="min-w-0 flex-1 space-y-3">
          <FormField label={t('fileManager.storageRoots.slug')} required>
            <UiInput
              size="sm"
              value={draft.slug}
              onChange={(event) => editDraft({ slug: event.target.value })}
              dir="ltr"
            />
          </FormField>
          <FormField label={t('fileManager.storageRoots.label')} required>
            <UiInput
              size="sm"
              value={draft.label}
              onChange={(event) => editDraft({ label: event.target.value })}
            />
          </FormField>
          <FormField label={t('fileManager.storageRoots.path')} required>
            <UiInput
              size="sm"
              value={draft.relativePath}
              onChange={(event) => editDraft({ relativePath: event.target.value })}
              dir="ltr"
            />
          </FormField>
          {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
        </div>
      </div>
    </CreateEditModalShell>
    {deleteTarget ? (
      <ConfirmDialogShell
        tone="danger"
        title={t('fileManager.storageRoots.deleteTitle')}
        icon={<Trash2 className="h-4 w-4" />}
        confirmIntent="destructive"
        confirmLabel={t('fileManager.storageRoots.deleteRoot')}
        confirmingLabel={t('actions.deleting')}
        isConfirming={isDeleting}
        error={deleteError}
        onConfirm={() => { void handleDelete(); }}
        onClose={() => setDeleteTarget(null)}
      >
        <DestructiveConfirmBody
          question={t('fileManager.storageRoots.deleteQuestion')}
          warning={t('fileManager.storageRoots.deleteWarning')}
          entityName={deleteTarget.label}
        />
      </ConfirmDialogShell>
    ) : null}
    </>
  );
};