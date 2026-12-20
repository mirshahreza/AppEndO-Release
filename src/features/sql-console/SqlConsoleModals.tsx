import React, { useState } from 'react';
import { Plus, Save, X } from 'lucide-react';
import { useCultureT } from '../../core/culture/CultureContext';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { formatApiErrorMessage } from '../../shared/api/client';
import { AppButton, UiInput } from '../../shared/ui';
import { CreateEditModalShell } from '../../shared/ui/CreateEditModalShell';
import {
  useCreateSqlConsoleCollectionMutation,
  useCreateSqlConsoleFolderMutation,
  useCreateSqlConsoleScriptMutation,
  useUpdateSqlConsoleScriptMutation,
} from '../../shared/api/queries/sql-console';
import type { SqlConsoleTab } from './sqlConsoleTabTypes';

export const NewCollectionModal: React.FC<{ onClose: () => void; onCreated: (collectionId: string) => void }> = ({
  onClose,
  onCreated,
}) => {
  const t = useCultureT();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const createMutation = useCreateSqlConsoleCollectionMutation();

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError(t('sqlConsole.modals.nameRequired'));
      return;
    }
    const created = await createMutation.mutateAsync({ name: name.trim() });
    onCreated(created.id);
    onClose();
  };

  return (
    <CreateEditModalShell title={t('sqlConsole.modals.newCollectionTitle')} onClose={onClose} footer={(
      <>
        <AppButton intent="cancel" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.cancel')}
        </AppButton>
        <AppButton intent="create" disabled={createMutation.isPending} onClick={() => { void handleSubmit(); }}>
          <Plus className="h-3.5 w-3.5" />
          {t('actions.create')}
        </AppButton>
      </>
    )}
    >
      <div className="flex flex-col gap-3 p-1">
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('sqlConsole.modals.nameLabel')}</span>
          <UiInput value={name} onChange={(event) => setName(event.target.value)} size="sm" ariaLabel={t('sqlConsole.modals.collectionNameAriaLabel')} placeholder={t('sqlConsole.modals.collectionNamePlaceholder')} />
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
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const createMutation = useCreateSqlConsoleFolderMutation();

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError(t('sqlConsole.modals.nameRequired'));
      return;
    }
    await createMutation.mutateAsync({ collectionId, parentFolderId, name: name.trim() });
    onClose();
  };

  return (
    <CreateEditModalShell title={t('sqlConsole.modals.newFolderTitle')} onClose={onClose} footer={(
      <>
        <AppButton intent="cancel" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.cancel')}
        </AppButton>
        <AppButton intent="create" disabled={createMutation.isPending} onClick={() => { void handleSubmit(); }}>
          <Plus className="h-3.5 w-3.5" />
          {t('actions.create')}
        </AppButton>
      </>
    )}
    >
      <div className="flex flex-col gap-3 p-1">
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('sqlConsole.modals.nameLabel')}</span>
          <UiInput value={name} onChange={(event) => setName(event.target.value)} size="sm" ariaLabel={t('sqlConsole.modals.folderNameAriaLabel')} placeholder={t('sqlConsole.modals.folderNamePlaceholder')} />
        </div>
        {error ? <p className="text-[11px] text-rose-600">{error}</p> : null}
      </div>
    </CreateEditModalShell>
  );
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isPlaceholderTabName = (name: string, t: TranslationFn): boolean => {
  const [before = '', after = ''] = t('sqlConsole.tab.defaultName').split('{n}');
  return new RegExp(`^${escapeRegExp(before)}\\d+${escapeRegExp(after)}$`).test(name);
};

export const SaveScriptModal: React.FC<{
  tab: SqlConsoleTab;
  dataSourceId: string;
  onClose: () => void;
  onSaved: (info: { collectionId: string | null; folderId: string | null; scriptId: string; name: string }) => void;
}> = ({ tab, dataSourceId, onClose, onSaved }) => {
  const t = useCultureT();
  const [name, setName] = useState(isPlaceholderTabName(tab.name, t) ? '' : tab.name);
  const [error, setError] = useState<string | null>(null);
  const createMutation = useCreateSqlConsoleScriptMutation();
  const updateMutation = useUpdateSqlConsoleScriptMutation();

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError(t('sqlConsole.modals.nameRequired'));
      return;
    }
    const destinationCollectionId = tab.collectionId ?? null;
    const payload = {
      name: name.trim(),
      sql: tab.sql,
      dataSourceId,
      folderId: destinationCollectionId ? (tab.folderId ?? null) : null,
    };
    try {
      if (tab.savedScriptId) {
        await updateMutation.mutateAsync({
          id: tab.savedScriptId,
          collectionId: destinationCollectionId,
          ...payload,
        });
        onSaved({
          collectionId: destinationCollectionId,
          folderId: payload.folderId,
          scriptId: tab.savedScriptId,
          name: payload.name,
        });
      } else {
        const created = await createMutation.mutateAsync({
          collectionId: destinationCollectionId,
          ...payload,
        });
        onSaved({
          collectionId: created.collectionId ?? destinationCollectionId,
          folderId: created.folderId ?? payload.folderId,
          scriptId: created.id,
          name: payload.name,
        });
      }
      onClose();
    } catch (submitError) {
      setError(formatApiErrorMessage(submitError));
    }
  };

  return (
    <CreateEditModalShell title={t('sqlConsole.modals.saveScriptTitle')} onClose={onClose} footer={(
      <>
        <AppButton intent="cancel" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.cancel')}
        </AppButton>
        <AppButton intent="create" disabled={createMutation.isPending || updateMutation.isPending} onClick={() => { void handleSubmit(); }}>
          <Save className="h-3.5 w-3.5" />
          {t('actions.save')}
        </AppButton>
      </>
    )}
    >
      <div className="flex flex-col gap-3 p-1">
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t('sqlConsole.modals.scriptNameLabel')}</span>
          <UiInput value={name} onChange={(event) => setName(event.target.value)} size="sm" ariaLabel={t('sqlConsole.modals.scriptNameLabel')} placeholder={t('sqlConsole.modals.scriptNamePlaceholder')} />
        </div>
        {error ? <p className="text-[11px] text-rose-600">{error}</p> : null}
      </div>
    </CreateEditModalShell>
  );
};
