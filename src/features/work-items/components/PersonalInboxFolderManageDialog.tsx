import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FolderOpen, FolderPlus, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import {
  AppButton,
  ConfirmDialogShell,
  DestructiveConfirmBody,
  FormField,
  UiInput,
} from '../../../shared/ui';
import { ShellResponsiveDrawer } from '../../../shared/ui/shell-foundation/ShellResponsiveDrawer';
import type { PersonalInboxUserFolder } from '../../../shared/api/contracts/personal-inbox/types';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { personalInboxApi } from '../../../shared/api/personalInboxApi';
import { showAppFeedbackToast } from '../../../shared/ui/appFeedbackToast';
import { useCulture, useCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_SUBTLE_CLASS } from '../../../shared/ui/neutralTones';

type PersonalInboxFolderManageDialogProps = {
  open: boolean;
  onClose: () => void;
  folders: PersonalInboxUserFolder[];
  /** The folder list did not load, so an empty list does not mean "no folders". */
  loadFailed?: boolean;
  onFoldersChange: (folders: PersonalInboxUserFolder[]) => void;
  activeFolderToken: string;
  onActiveFolderChange: (token: string) => void;
};

export const PersonalInboxFolderManageDialog: React.FC<PersonalInboxFolderManageDialogProps> = ({
  open,
  onClose,
  folders,
  loadFailed = false,
  onFoldersChange,
  activeFolderToken,
  onActiveFolderChange,
}) => {
  const t = useCultureT();
  const culture = useCulture();
  const drawerSide = culture.direction === 'rtl' ? 'start' : 'end';
  const title = t('shell.inbox.folder.manageTitle');
  const createLabel = t('shell.inbox.folder.create');
  const nameLabel = t('shell.inbox.folder.createPrompt');
  const deleteLabel = t('shell.inbox.folder.deleteTitle');

  const [newFolderName, setNewFolderName] = useState('');
  const [renameDrafts, setRenameDrafts] = useState<Record<number, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<PersonalInboxUserFolder | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    if (!open) {
      return;
    }
    const next: Record<number, string> = {};
    for (const folder of folders) {
      next[folder.id] = folder.name;
    }
    setRenameDrafts(next);
    setNewFolderName('');
  }, [folders, open]);

  useEffect(() => {
    if (open) {
      setError(null);
    }
  }, [open]);

  /** A rename saves on blur, so it can fail after the drawer closed; only then it needs a toast. */
  const reportError = useCallback((err: unknown, fallbackKey: string) => {
    const message = formatDeleteErrorMessage(err, t, fallbackKey);
    if (openRef.current) {
      setError(message);
    } else {
      showAppFeedbackToast(message, { type: 'error' });
    }
  }, [t]);

  const reload = useCallback(async () => {
    const next = await personalInboxApi.listFolders();
    onFoldersChange(next);
  }, [onFoldersChange]);

  const handleRetryLoad = async () => {
    setBusy(true);
    setError(null);
    try {
      await reload();
    } catch (err) {
      reportError(err, 'shell.inbox.folder.loadFailed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    const name = newFolderName.trim();
    if (!name) {
      return;
    }
    setBusy(true);
    setCreating(true);
    setError(null);
    try {
      await personalInboxApi.createFolder(name);
      setNewFolderName('');
      await reload();
    } catch (err) {
      reportError(err, 'shell.inbox.folder.saveFailed');
    } finally {
      setBusy(false);
      setCreating(false);
    }
  };

  const handleRenameBlur = async (folder: PersonalInboxUserFolder) => {
    const draft = renameDrafts[folder.id]?.trim() ?? '';
    if (!draft || draft === folder.name) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await personalInboxApi.renameFolder(folder.id, draft);
      await reload();
    } catch (err) {
      reportError(err, 'shell.inbox.folder.saveFailed');
      setRenameDrafts((prev) => ({ ...prev, [folder.id]: folder.name }));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }
    setBusy(true);
    setDeleteError(null);
    try {
      await personalInboxApi.deleteFolder(deleteTarget.id);
    } catch (err) {
      setDeleteError(formatDeleteErrorMessage(err, t));
      setBusy(false);
      return;
    }
    if (activeFolderToken === `u:${deleteTarget.id}`) {
      onActiveFolderChange('');
    }
    setDeleteTarget(null);
    try {
      await reload();
    } catch (err) {
      reportError(err, 'shell.inbox.folder.loadFailed');
    } finally {
      setBusy(false);
    }
  };

  const handleDrawerOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      onClose();
    }
  };

  return (
    <>
      <ShellResponsiveDrawer
        open={open}
        onOpenChange={handleDrawerOpenChange}
        side={drawerSide}
        title={title}
        ariaLabel={title}
        closeLabel={t('actions.close')}
        closeOnEscape={!deleteTarget}
        className="w-[min(24rem,92vw)]"
      >
        <div className={cn('flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-3 text-sm', TEXT_DEFAULT_CLASS)}>
          <FormField label={nameLabel} className="shrink-0" labelClassName="normal-case tracking-normal">
            <div className="flex items-center gap-2">
              <UiInput
                size="sm"
                value={newFolderName}
                onChange={(event) => setNewFolderName(event.target.value)}
                aria-label={nameLabel}
                className="min-w-0 flex-1"
                disabled={busy}
                dir="auto"
              />
              <AppButton
                size="sm"
                intent="primary"
                className="shrink-0"
                disabled={busy || !newFolderName.trim()}
                onClick={() => void handleCreate()}
              >
                {creating
                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  : <FolderPlus className="h-3.5 w-3.5" aria-hidden />}
                {createLabel}
              </AppButton>
            </div>
          </FormField>

          {error ? (
            <p role="alert" className="shrink-0 text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p>
          ) : null}

          <section className="flex min-h-0 flex-1 flex-col">
            <p className={cn('mb-2 shrink-0 text-xs font-semibold', TEXT_DEFAULT_CLASS)}>
              {t('shell.inbox.folder.myFoldersHeading')}
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {folders.length === 0 && loadFailed ? (
                <div className="flex min-h-[10rem] flex-col items-center justify-center gap-3 px-4 py-8 text-center">
                  <p role="alert" className="max-w-[16rem] text-xs text-rose-600">{t('shell.inbox.folder.loadFailed')}</p>
                  <AppButton size="sm" intent="utility" disabled={busy} onClick={() => void handleRetryLoad()}>
                    <RefreshCw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} aria-hidden />
                    {t('errors.retry')}
                  </AppButton>
                </div>
              ) : folders.length === 0 ? (
                <div className="flex min-h-[10rem] flex-col items-center justify-center px-4 py-8 text-center">
                  <FolderOpen className={cn('mb-2 h-5 w-5', TEXT_SUBTLE_CLASS)} aria-hidden />
                  <p className={cn('m-0 max-w-[16rem] text-xs leading-relaxed', TEXT_MUTED_CLASS)}>
                    {t('shell.inbox.folder.manageEmpty')}
                  </p>
                </div>
              ) : (
                <ul className="space-y-1">
                  {folders.map((folder) => (
                    <li
                      key={folder.id}
                      className={cn('flex items-center gap-1.5', busy && 'opacity-70')}
                    >
                      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-primary-600" aria-hidden />
                      <UiInput
                        size="sm"
                        value={renameDrafts[folder.id] ?? folder.name}
                        onChange={(event) => setRenameDrafts((prev) => ({
                          ...prev,
                          [folder.id]: event.target.value,
                        }))}
                        onBlur={() => void handleRenameBlur(folder)}
                        aria-label={`${nameLabel}: ${folder.name}`}
                        className="min-w-0 flex-1"
                        disabled={busy}
                        dir="auto"
                      />
                      <AppButton
                        size="icon-sm"
                        intent="ghost"
                        aria-label={`${deleteLabel}: ${folder.name}`}
                        title={deleteLabel}
                        disabled={busy}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(folder);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-600" aria-hidden />
                      </AppButton>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </ShellResponsiveDrawer>

      {deleteTarget ? (
        <ConfirmDialogShell
          size="md"
          title={deleteLabel}
          icon={<Trash2 className="h-4 w-4" />}
          onClose={() => setDeleteTarget(null)}
          confirmLabel={deleteLabel}
          confirmingLabel={t('actions.deleting')}
          onConfirm={() => void confirmDelete()}
          isConfirming={busy}
          error={deleteError}
        >
          <DestructiveConfirmBody
            question={t('shell.inbox.folder.deleteQuestion')}
            warning={t('shell.inbox.folder.deleteWarning')}
            entityName={deleteTarget.name}
          />
        </ConfirmDialogShell>
      ) : null}
    </>
  );
};
