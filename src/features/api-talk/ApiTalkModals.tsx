import React, { useState } from "react";
import { Check, FolderPlus, Library, Loader2, Plus, Save, X } from "lucide-react";
import { AppButton, FormField, QueryErrorPanel, UiInput, UiSelect, UiTextarea } from "../../shared/ui";
import { CreateEditModalShell } from "../../shared/ui/CreateEditModalShell";
import { useCultureT } from "../../core/culture/CultureContext";
import {
  useCreateHttpWorkshopCollectionMutation,
  useCreateHttpWorkshopFolderMutation,
  useCreateHttpWorkshopRequestMutation,
  useHttpWorkshopCollectionsQuery,
  useHttpWorkshopFoldersQuery,
  useUpdateHttpWorkshopRequestMutation,
  type HttpWorkshopAuthInput,
} from "../../shared/api/queries/api-talk";
import { authInputFromTab, type WorkshopTab } from "./apiTalkTabTypes";
import { formatDeleteErrorMessage } from "../../shared/api/mutationErrorMessage";

const ICON_CLASS = "h-3.5 w-3.5";

const ModalError: React.FC<{ text: string | null }> = ({ text }) => (
  text ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{text}</bdi></p> : null
);

type ModalFooterProps = {
  submitLabel: string;
  submitIcon: React.ReactNode;
  busy: boolean;
  disabled?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
};

const ModalFooter: React.FC<ModalFooterProps> = ({ submitLabel, submitIcon, busy, disabled = false, onCancel, onSubmit }) => {
  const t = useCultureT();
  return (
    <>
      <AppButton intent="cancel" size="sm" disabled={busy} onClick={onCancel}>
        <X className={ICON_CLASS} />
        {t("actions.cancel")}
      </AppButton>
      <AppButton intent="create" size="sm" disabled={busy || disabled} onClick={onSubmit}>
        {busy ? <Loader2 className={`${ICON_CLASS} animate-spin`} /> : submitIcon}
        {busy ? t("actions.saving") : submitLabel}
      </AppButton>
    </>
  );
};

export const NewCollectionModal: React.FC<{ onClose: () => void; onCreated: (collectionId: string) => void }> = ({ onClose, onCreated }) => {
  const t = useCultureT();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const createMutation = useCreateHttpWorkshopCollectionMutation();

  const handleSubmit = async () => {
    if (!name.trim()) {
      setNameError(t("apiTalk.common.nameRequired"));
      return;
    }
    if (createMutation.isPending) return;
    setError(null);
    try {
      const created = await createMutation.mutateAsync({ name: name.trim(), description: description.trim() || undefined });
      onCreated(created.id);
      onClose();
    } catch (caught) {
      setError(formatDeleteErrorMessage(caught, t, "apiTalk.modal.newCollection.failed"));
    }
  };

  return (
    <CreateEditModalShell
      size="md"
      title={t("apiTalk.modal.newCollection.title")}
      icon={<Library />}
      onClose={createMutation.isPending ? () => undefined : onClose}
      footer={(
        <ModalFooter
          submitLabel={t("apiTalk.common.create")}
          submitIcon={<Plus className={ICON_CLASS} />}
          busy={createMutation.isPending}
          onCancel={onClose}
          onSubmit={() => { void handleSubmit(); }}
        />
      )}
    >
      <div className="flex flex-col gap-3">
        <FormField label={t("apiTalk.common.name")} required error={nameError}>
          <UiInput value={name} onChange={(event) => { setName(event.target.value); setNameError(null); }} size="sm" ariaLabel={t("apiTalk.modal.newCollection.nameAria")} placeholder={t("apiTalk.modal.newCollection.namePlaceholder")} />
        </FormField>
        <FormField label={t("apiTalk.modal.newCollection.description")}>
          <UiTextarea value={description} onChange={(event) => setDescription(event.target.value)} ariaLabel={t("apiTalk.modal.newCollection.descriptionAria")} rows={2} />
        </FormField>
        <ModalError text={error} />
      </div>
    </CreateEditModalShell>
  );
};

export const NewFolderModal: React.FC<{
  collectionId: string;
  parentFolderId: string | null;
  onClose: () => void;
}> = ({ collectionId, parentFolderId, onClose }) => {
  const t = useCultureT();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const createMutation = useCreateHttpWorkshopFolderMutation();

  const handleSubmit = async () => {
    if (!name.trim()) {
      setNameError(t("apiTalk.common.nameRequired"));
      return;
    }
    if (createMutation.isPending) return;
    setError(null);
    try {
      await createMutation.mutateAsync({ collectionId, parentFolderId, name: name.trim() });
      onClose();
    } catch (caught) {
      setError(formatDeleteErrorMessage(caught, t, "apiTalk.modal.newFolder.failed"));
    }
  };

  return (
    <CreateEditModalShell
      size="md"
      title={t("apiTalk.modal.newFolder.title")}
      icon={<FolderPlus />}
      onClose={createMutation.isPending ? () => undefined : onClose}
      footer={(
        <ModalFooter
          submitLabel={t("apiTalk.common.create")}
          submitIcon={<Plus className={ICON_CLASS} />}
          busy={createMutation.isPending}
          onCancel={onClose}
          onSubmit={() => { void handleSubmit(); }}
        />
      )}
    >
      <div className="flex flex-col gap-3">
        <FormField label={t("apiTalk.common.name")} required error={nameError}>
          <UiInput value={name} onChange={(event) => { setName(event.target.value); setNameError(null); }} size="sm" ariaLabel={t("apiTalk.modal.newFolder.nameAria")} placeholder={t("apiTalk.modal.newFolder.namePlaceholder")} />
        </FormField>
        <ModalError text={error} />
      </div>
    </CreateEditModalShell>
  );
};

export const SaveRequestModal: React.FC<{
  tab: WorkshopTab;
  onClose: () => void;
  onSaved: (info: { collectionId: string; folderId: string | null; requestId: string; name: string }) => void;
}> = ({ tab, onClose, onSaved }) => {
  const t = useCultureT();
  const collectionsQuery = useHttpWorkshopCollectionsQuery();
  const [name, setName] = useState(tab.name === t("apiTalk.request.untitled") ? "" : tab.name);
  const [collectionId, setCollectionId] = useState(tab.collectionId ?? "");
  const [folderId, setFolderId] = useState<string>(tab.folderId ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const foldersQuery = useHttpWorkshopFoldersQuery(collectionId || null);
  const createMutation = useCreateHttpWorkshopRequestMutation();
  const updateMutation = useUpdateHttpWorkshopRequestMutation();
  const isSaving = createMutation.isPending || updateMutation.isPending;
  // Without the folder list the request could be saved in the wrong place, so saving waits for it.
  const foldersFailed = Boolean(collectionId) && foldersQuery.isError;

  const handleSubmit = async () => {
    if (!name.trim()) {
      setNameError(t("apiTalk.common.nameRequired"));
      return;
    }
    if (!collectionId) {
      setError(t("apiTalk.modal.saveRequest.pickCollectionError"));
      return;
    }
    const auth = authInputFromTab(tab) as HttpWorkshopAuthInput;
    const payload = {
      name: name.trim(),
      method: tab.method,
      url: tab.url,
      queryParams: tab.queryParams ?? [],
      headers: tab.headers ?? [],
      bodyMode: tab.bodyMode,
      bodyRaw: tab.bodyMode !== "none" ? tab.bodyRaw : undefined,
      auth,
      folderId: folderId || null,
    };
    if (isSaving) return;
    setError(null);
    try {
      if (tab.savedRequestId) {
        await updateMutation.mutateAsync({ id: tab.savedRequestId, collectionId, ...payload });
        onSaved({ collectionId, folderId: folderId || null, requestId: tab.savedRequestId, name: payload.name });
      } else {
        const created = await createMutation.mutateAsync({ collectionId, ...payload });
        onSaved({ collectionId, folderId: folderId || null, requestId: created.id, name: payload.name });
      }
      onClose();
    } catch (caught) {
      setError(formatDeleteErrorMessage(caught, t, "apiTalk.modal.saveRequest.failed"));
    }
  };

  return (
    <CreateEditModalShell
      size="md"
      title={t("apiTalk.modal.saveRequest.title")}
      icon={<Save />}
      onClose={isSaving ? () => undefined : onClose}
      footer={(
        <ModalFooter
          submitLabel={t("apiTalk.common.save")}
          submitIcon={<Check className={ICON_CLASS} />}
          busy={isSaving}
          disabled={collectionsQuery.isError || foldersFailed}
          onCancel={onClose}
          onSubmit={() => { void handleSubmit(); }}
        />
      )}
    >
      <div className="flex flex-col gap-3">
        <FormField label={t("apiTalk.modal.saveRequest.requestName")} required error={nameError}>
          <UiInput value={name} onChange={(event) => { setName(event.target.value); setNameError(null); }} size="sm" ariaLabel={t("apiTalk.modal.saveRequest.requestName")} placeholder={t("apiTalk.modal.saveRequest.namePlaceholder")} />
        </FormField>
        <FormField label={t("apiTalk.modal.saveRequest.collection")}>
          <UiSelect value={collectionId} onChange={(event) => { setCollectionId(event.target.value); setFolderId(""); }} size="sm" ariaLabel={t("apiTalk.modal.saveRequest.collectionAria")}>
            <option value="">{t("apiTalk.modal.saveRequest.pickCollection")}</option>
            {(collectionsQuery.data ?? []).map((collection) => (
              <option key={collection.id} value={collection.id}>{collection.name}</option>
            ))}
          </UiSelect>
        </FormField>
        {collectionId ? (
          <FormField label={t("apiTalk.modal.saveRequest.folder")}>
            <UiSelect value={folderId} onChange={(event) => setFolderId(event.target.value)} size="sm" ariaLabel={t("apiTalk.modal.saveRequest.folderAria")}>
              <option value="">{t("apiTalk.modal.saveRequest.rootFolder")}</option>
              {(foldersQuery.data ?? []).map((folder) => (
                <option key={folder.id} value={folder.id}>{folder.name}</option>
              ))}
            </UiSelect>
          </FormField>
        ) : null}
        {collectionsQuery.isError || foldersFailed ? (
          <QueryErrorPanel
            message={t("apiTalk.modal.saveRequest.loadFailed")}
            onRetry={() => { void (collectionsQuery.isError ? collectionsQuery.refetch() : foldersQuery.refetch()); }}
            isRetrying={collectionsQuery.isFetching || foldersQuery.isFetching}
            className="h-auto py-3"
          />
        ) : null}
        <ModalError text={error} />
      </div>
    </CreateEditModalShell>
  );
};

