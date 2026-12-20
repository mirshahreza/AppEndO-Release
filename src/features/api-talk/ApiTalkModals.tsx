import React, { useState } from "react";
import { AppButton, UiInput, UiSelect, UiTextarea } from "../../shared/ui";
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

export const NewCollectionModal: React.FC<{ onClose: () => void; onCreated: (collectionId: string) => void }> = ({ onClose, onCreated }) => {
  const t = useCultureT();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const createMutation = useCreateHttpWorkshopCollectionMutation();

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError(t("apiTalk.common.nameRequired"));
      return;
    }
    const created = await createMutation.mutateAsync({ name: name.trim(), description: description.trim() || undefined });
    onCreated(created.id);
    onClose();
  };

  return (
    <CreateEditModalShell title={t("apiTalk.modal.newCollection.title")} onClose={onClose} footer={(
      <>
        <AppButton intent="cancel" onClick={onClose}>{t("apiTalk.common.cancel")}</AppButton>
        <AppButton intent="create" disabled={createMutation.isPending} onClick={() => { void handleSubmit(); }}>{t("apiTalk.common.create")}</AppButton>
      </>
    )}>
      <div className="flex flex-col gap-3 p-1">
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.common.name")}</span>
          <UiInput value={name} onChange={(event) => setName(event.target.value)} size="sm" ariaLabel={t("apiTalk.modal.newCollection.nameAria")} placeholder={t("apiTalk.modal.newCollection.namePlaceholder")} />
        </div>
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.modal.newCollection.description")}</span>
          <UiTextarea value={description} onChange={(event) => setDescription(event.target.value)} ariaLabel={t("apiTalk.modal.newCollection.descriptionAria")} rows={2} />
        </div>
        {error ? <p className="text-[11px] text-rose-600">{error}</p> : null}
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
  const [error, setError] = useState<string | null>(null);
  const createMutation = useCreateHttpWorkshopFolderMutation();

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError(t("apiTalk.common.nameRequired"));
      return;
    }
    await createMutation.mutateAsync({ collectionId, parentFolderId, name: name.trim() });
    onClose();
  };

  return (
    <CreateEditModalShell title={t("apiTalk.modal.newFolder.title")} onClose={onClose} footer={(
      <>
        <AppButton intent="cancel" onClick={onClose}>{t("apiTalk.common.cancel")}</AppButton>
        <AppButton intent="create" disabled={createMutation.isPending} onClick={() => { void handleSubmit(); }}>{t("apiTalk.common.create")}</AppButton>
      </>
    )}>
      <div className="flex flex-col gap-3 p-1">
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.common.name")}</span>
          <UiInput value={name} onChange={(event) => setName(event.target.value)} size="sm" ariaLabel={t("apiTalk.modal.newFolder.nameAria")} placeholder={t("apiTalk.modal.newFolder.namePlaceholder")} />
        </div>
        {error ? <p className="text-[11px] text-rose-600">{error}</p> : null}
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
  const [error, setError] = useState<string | null>(null);
  const foldersQuery = useHttpWorkshopFoldersQuery(collectionId || null);
  const createMutation = useCreateHttpWorkshopRequestMutation();
  const updateMutation = useUpdateHttpWorkshopRequestMutation();

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError(t("apiTalk.common.nameRequired"));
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
    if (tab.savedRequestId) {
      await updateMutation.mutateAsync({ id: tab.savedRequestId, collectionId, ...payload });
      onSaved({ collectionId, folderId: folderId || null, requestId: tab.savedRequestId, name: payload.name });
    } else {
      const created = await createMutation.mutateAsync({ collectionId, ...payload });
      onSaved({ collectionId, folderId: folderId || null, requestId: created.id, name: payload.name });
    }
    onClose();
  };

  return (
    <CreateEditModalShell title={t("apiTalk.modal.saveRequest.title")} onClose={onClose} footer={(
      <>
        <AppButton intent="cancel" onClick={onClose}>{t("apiTalk.common.cancel")}</AppButton>
        <AppButton intent="create" disabled={createMutation.isPending || updateMutation.isPending} onClick={() => { void handleSubmit(); }}>{t("apiTalk.common.save")}</AppButton>
      </>
    )}>
      <div className="flex flex-col gap-3 p-1">
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.modal.saveRequest.requestName")}</span>
          <UiInput value={name} onChange={(event) => setName(event.target.value)} size="sm" ariaLabel={t("apiTalk.modal.saveRequest.requestName")} placeholder={t("apiTalk.modal.saveRequest.namePlaceholder")} />
        </div>
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.modal.saveRequest.collection")}</span>
          <UiSelect value={collectionId} onChange={(event) => { setCollectionId(event.target.value); setFolderId(""); }} size="sm" ariaLabel={t("apiTalk.modal.saveRequest.collectionAria")}>
            <option value="">{t("apiTalk.modal.saveRequest.pickCollection")}</option>
            {(collectionsQuery.data ?? []).map((collection) => (
              <option key={collection.id} value={collection.id}>{collection.name}</option>
            ))}
          </UiSelect>
        </div>
        {collectionId ? (
          <div>
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.modal.saveRequest.folder")}</span>
            <UiSelect value={folderId} onChange={(event) => setFolderId(event.target.value)} size="sm" ariaLabel={t("apiTalk.modal.saveRequest.folderAria")}>
              <option value="">{t("apiTalk.modal.saveRequest.rootFolder")}</option>
              {(foldersQuery.data ?? []).map((folder) => (
                <option key={folder.id} value={folder.id}>{folder.name}</option>
              ))}
            </UiSelect>
          </div>
        ) : null}
        {error ? <p className="text-[11px] text-rose-600">{error}</p> : null}
      </div>
    </CreateEditModalShell>
  );
};

