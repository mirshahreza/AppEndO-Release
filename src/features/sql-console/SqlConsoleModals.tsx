import React, { useState } from 'react';
import { FileCode2, FolderPlus, Library, Loader2, Plus, Save, X } from 'lucide-react';
import { useCultureT } from '../../core/culture/CultureContext';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { formatDeleteErrorMessage } from '../../shared/api/mutationErrorMessage';
import { AppButton, FormField, UiInput } from '../../shared/ui';
import { CreateEditModalShell } from '../../shared/ui/CreateEditModalShell';
import {
  useCreateSqlConsoleCollectionMutation,
  useCreateSqlConsoleFolderMutation,
  useCreateSqlConsoleScriptMutation,
  useUpdateSqlConsoleScriptMutation,
} from '../../shared/api/queries/sql-console';
import type { SqlConsoleTab } from './sqlConsoleTabTypes';

const ignoreClose = () => undefined;

/** The SQL console mutations resolve without an item when the server refuses the save. */
const requireSaved = <T,>(item: T | null | undefined): T => {
  if (!item) {
    throw new TypeError('The server returned no saved item.');
  }
  return item;
};

type NameDialogProps = {
  title: string;
  icon: React.ReactNode;
  fieldLabel: string;
  inputAriaLabel?: string;
  placeholder: string;
  initialName?: string;
  submitKind: 'create' | 'save';
  isBusy: boolean;
  /** Translation key of the message shown when the server gives no reason of its own. */
  failedKey: string;
  onClose: () => void;
  /** Runs with the trimmed name; a rejection keeps the dialog open and shows the reason. */
  onSubmit: (name: string) => Promise<void>;
};

const NameDialog: React.FC<NameDialogProps> = ({
  title,
  icon,
  fieldLabel,
  inputAriaLabel = fieldLabel,
  placeholder,
  initialName = '',
  submitKind,
  isBusy,
  failedKey,
  onClose,
  onSubmit,
}) => {
  const t = useCultureT();
  const [name, setName] = useState(initialName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const SubmitIcon = submitKind === 'create' ? Plus : Save;

  const handleSubmit = async () => {
    if (isBusy) return;
    if (!name.trim()) {
      setNameError(t('sqlConsole.modals.nameRequired'));
      return;
    }
    setSubmitError(null);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (error) {
      // A TypeError is the missing item of a refused save, not a reason to show.
      setSubmitError(formatDeleteErrorMessage(error instanceof TypeError ? null : error, t, failedKey));
    }
  };

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={title}
      title={(
        <span className="inline-flex items-center gap-2">
          {icon}
          {title}
        </span>
      )}
      onClose={isBusy ? ignoreClose : onClose}
      closeOnEscape={!isBusy}
      showCloseButton={!isBusy}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={isBusy} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={isBusy} onClick={() => { void handleSubmit(); }}>
            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <SubmitIcon className="h-3.5 w-3.5" />}
            {isBusy
              ? t('actions.saving')
              : t(submitKind === 'create' ? 'actions.create' : 'actions.save')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <FormField label={fieldLabel} required error={nameError} feedbackPlacement="below">
          <UiInput
            autoFocus
            size="sm"
            value={name}
            disabled={isBusy}
            ariaLabel={inputAriaLabel}
            placeholder={placeholder}
            onChange={(event) => {
              setName(event.target.value);
              setNameError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleSubmit();
              }
            }}
          />
        </FormField>
        {submitError ? <p role="alert" className="text-xs text-rose-700">{submitError}</p> : null}
      </div>
    </CreateEditModalShell>
  );
};

export const NewCollectionModal: React.FC<{ onClose: () => void; onCreated: (collectionId: string) => void }> = ({
  onClose,
  onCreated,
}) => {
  const t = useCultureT();
  const createMutation = useCreateSqlConsoleCollectionMutation();

  return (
    <NameDialog
      title={t('sqlConsole.modals.newCollectionTitle')}
      icon={<Library className="h-4 w-4 text-indigo-600" />}
      fieldLabel={t('sqlConsole.modals.nameLabel')}
      inputAriaLabel={t('sqlConsole.modals.collectionNameAriaLabel')}
      placeholder={t('sqlConsole.modals.collectionNamePlaceholder')}
      submitKind="create"
      isBusy={createMutation.isPending}
      failedKey="sqlConsole.modals.createCollectionFailed"
      onClose={onClose}
      onSubmit={async (name) => {
        const created = await createMutation.mutateAsync({ name });
        onCreated(requireSaved(created).id);
      }}
    />
  );
};

export const NewFolderModal: React.FC<{
  collectionId: string;
  parentFolderId: string | null;
  onClose: () => void;
}> = ({ collectionId, parentFolderId, onClose }) => {
  const t = useCultureT();
  const createMutation = useCreateSqlConsoleFolderMutation();

  return (
    <NameDialog
      title={t('sqlConsole.modals.newFolderTitle')}
      icon={<FolderPlus className="h-4 w-4 text-indigo-600" />}
      fieldLabel={t('sqlConsole.modals.nameLabel')}
      inputAriaLabel={t('sqlConsole.modals.folderNameAriaLabel')}
      placeholder={t('sqlConsole.modals.folderNamePlaceholder')}
      submitKind="create"
      isBusy={createMutation.isPending}
      failedKey="sqlConsole.modals.createFolderFailed"
      onClose={onClose}
      onSubmit={async (name) => {
        requireSaved(await createMutation.mutateAsync({ collectionId, parentFolderId, name }));
      }}
    />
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
  const createMutation = useCreateSqlConsoleScriptMutation();
  const updateMutation = useUpdateSqlConsoleScriptMutation();

  return (
    <NameDialog
      title={t('sqlConsole.modals.saveScriptTitle')}
      icon={<FileCode2 className="h-4 w-4 text-indigo-600" />}
      fieldLabel={t('sqlConsole.modals.scriptNameLabel')}
      placeholder={t('sqlConsole.modals.scriptNamePlaceholder')}
      initialName={isPlaceholderTabName(tab.name, t) ? '' : tab.name}
      submitKind="save"
      isBusy={createMutation.isPending || updateMutation.isPending}
      failedKey="sqlConsole.modals.saveScriptFailed"
      onClose={onClose}
      onSubmit={async (name) => {
        const destinationCollectionId = tab.collectionId ?? null;
        const payload = {
          name,
          sql: tab.sql,
          dataSourceId,
          folderId: destinationCollectionId ? (tab.folderId ?? null) : null,
        };
        if (tab.savedScriptId) {
          requireSaved(await updateMutation.mutateAsync({
            id: tab.savedScriptId,
            collectionId: destinationCollectionId,
            ...payload,
          }));
          onSaved({
            collectionId: destinationCollectionId,
            folderId: payload.folderId,
            scriptId: tab.savedScriptId,
            name: payload.name,
          });
        } else {
          const created = requireSaved(await createMutation.mutateAsync({
            collectionId: destinationCollectionId,
            ...payload,
          }));
          onSaved({
            collectionId: created.collectionId ?? destinationCollectionId,
            folderId: created.folderId ?? payload.folderId,
            scriptId: created.id,
            name: payload.name,
          });
        }
      }}
    />
  );
};
