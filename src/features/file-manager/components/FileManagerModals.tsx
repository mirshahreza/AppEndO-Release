import React from 'react';
import { AlertTriangle, ArrowRight, FolderMinus, Loader2, Pencil, Plus, Replace, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  ConfirmDialogShell,
  CreateEditModalShell,
  DestructiveConfirmBody,
  FormField,
  UiInput,
} from '../../../shared/ui';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { FileManagerPageModel } from '../hooks/useFileManagerPage';
import { getFileManagerEntryName } from '../constants';
import { cn } from '../../../lib/utils';
import {
  TEXT_DEFAULT_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type FileManagerModalProps = {
  page: FileManagerPageModel;
};

/** Paths the server never serves, shown as they are. */
const BLOCKED_PROJECT_PATHS = '.env, settings.json, node_modules, .git';

type NameFormModalProps = {
  title: string;
  icon: React.ReactNode;
  inputId: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error: string | null;
  busy: boolean;
  submitLabel: string;
  submitIcon: React.ReactNode;
  onClose: () => void;
  onSubmit: () => void;
};

const NameFormModal: React.FC<NameFormModalProps> = ({
  title,
  icon,
  inputId,
  label,
  value,
  onChange,
  placeholder,
  error,
  busy,
  submitLabel,
  submitIcon,
  onClose,
  onSubmit,
}) => {
  const t = useOptionalCultureT();

  return (
    <CreateEditModalShell
      size="sm"
      ariaLabel={title}
      title={(
        <span className="flex items-center gap-2">
          {icon}
          {title}
        </span>
      )}
      onClose={busy ? () => undefined : onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" disabled={busy} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={busy || !value.trim()} onClick={onSubmit}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : submitIcon}
            {busy ? t('actions.saving') : submitLabel}
          </AppButton>
        </>
      )}
    >
      <FormField label={label} required invalid={Boolean(error)}>
        <UiInput
          id={inputId}
          size="sm"
          value={value}
          ariaLabel={label}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoFocus
        />
      </FormField>
      {error ? (
        <p role="alert" className="mt-2 text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p>
      ) : null}
    </CreateEditModalShell>
  );
};

export const FileManagerCreateModal: React.FC<FileManagerModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  if (!page.createMode) {
    return null;
  }

  return (
    <NameFormModal
      title={t(page.createMode === 'folder' ? 'fileManager.dialog.newFolder' : 'fileManager.dialog.newFile')}
      icon={<Plus className="h-4 w-4 shrink-0 text-sky-600" />}
      inputId="file-manager-create-name"
      label={t('fileManager.dialog.name')}
      value={page.createName}
      onChange={page.setCreateName}
      placeholder={page.createMode === 'folder' ? 'my-folder' : 'notes.txt'}
      error={page.actionError}
      busy={page.isCreating}
      submitLabel={t('actions.create')}
      submitIcon={<Plus className="h-3.5 w-3.5" />}
      onClose={page.closeCreateModal}
      onSubmit={() => { void page.submitCreate(); }}
    />
  );
};

export const FileManagerRenameModal: React.FC<FileManagerModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  if (!page.renameTarget) {
    return null;
  }

  return (
    <NameFormModal
      title={t('fileManager.dialog.rename')}
      icon={<Pencil className="h-4 w-4 shrink-0 text-sky-600" />}
      inputId="file-manager-rename-name"
      label={t('fileManager.dialog.newName')}
      value={page.renameName}
      onChange={page.setRenameName}
      error={page.actionError}
      busy={page.isRenaming}
      submitLabel={t('fileManager.dialog.rename')}
      submitIcon={<Pencil className="h-3.5 w-3.5" />}
      onClose={page.closeRenameModal}
      onSubmit={() => { void page.submitRename(); }}
    />
  );
};

export const FileManagerDeleteModal: React.FC<FileManagerModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  if (!page.deleteTarget) {
    return null;
  }

  const isDirectory = page.deleteTarget.kind === 'directory';

  return (
    <ConfirmDialogShell
      size="md"
      title={t(isDirectory ? 'fileManager.dialog.deleteFolderTitle' : 'fileManager.dialog.deleteFileTitle')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={page.closeDeleteModal}
      onConfirm={() => { void page.submitDelete(); }}
      confirmLabel={t('actions.delete')}
      confirmingLabel={t('actions.deleting')}
      confirmIntent="destructive"
      isConfirming={page.isDeleting}
      error={page.actionError}
    >
      <DestructiveConfirmBody
        question={t(isDirectory ? 'fileManager.dialog.deleteFolderQuestion' : 'fileManager.dialog.deleteFileQuestion')}
        entityName={page.deleteTarget.name}
        entityDetail={page.deleteTarget.path}
        warning={isDirectory ? t('fileManager.dialog.deleteFolderWarning') : undefined}
      />
    </ConfirmDialogShell>
  );
};

export const FileManagerEmptyFolderModal: React.FC<FileManagerModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  if (!page.emptyFolderTarget) {
    return null;
  }

  return (
    <ConfirmDialogShell
      size="md"
      title={t('fileManager.dialog.emptyFolder')}
      icon={<FolderMinus className="h-4 w-4" />}
      onClose={page.closeEmptyFolderModal}
      onConfirm={() => { void page.submitEmptyFolder(); }}
      confirmLabel={t('fileManager.dialog.emptyFolder')}
      confirmingLabel={t('fileManager.dialog.emptying')}
      confirmIcon={<FolderMinus className="h-3.5 w-3.5" />}
      confirmIntent="destructive"
      isConfirming={page.isEmptyingFolder}
      error={page.actionError}
    >
      <DestructiveConfirmBody
        question={t('fileManager.dialog.emptyFolderQuestion')}
        entityName={page.emptyFolderTarget.name}
        entityDetail={page.emptyFolderTarget.path}
        warning={t('fileManager.dialog.emptyFolderWarning')}
      />
    </ConfirmDialogShell>
  );
};

type ReplaceConfirmModalProps = {
  entryName: string;
  destinationName?: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
};

const ReplaceConfirmModal: React.FC<ReplaceConfirmModalProps> = ({
  entryName,
  destinationName,
  busy,
  error,
  onClose,
  onConfirm,
}) => {
  const t = useOptionalCultureT();

  return (
    <ConfirmDialogShell
      size="md"
      title={t('fileManager.dialog.replaceTitle')}
      tone="default"
      icon={<AlertTriangle className="h-4 w-4" />}
      iconToneClassName="text-amber-600"
      onClose={onClose}
      onConfirm={onConfirm}
      confirmLabel={t('fileManager.dialog.replace')}
      confirmingLabel={t('fileManager.dialog.replacing')}
      confirmIcon={<Replace className="h-3.5 w-3.5" />}
      confirmIntent="destructive"
      isConfirming={busy}
      error={error}
    >
      <div className={cn('space-y-2 text-sm', TEXT_DEFAULT_CLASS)}>
        <p>{t('fileManager.dialog.replaceExists')}</p>
        <p className={cn('break-all font-semibold', TEXT_STRONG_CLASS)}><bdi>{entryName}</bdi></p>
        {destinationName ? (
          <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>
            {interpolateOperationsTemplate(t('fileManager.dialog.replaceDestination'), { name: destinationName })}
          </p>
        ) : null}
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('fileManager.dialog.replaceHelp')}</p>
        <p className="text-xs text-amber-700">{t('fileManager.dialog.replaceFolderWarning')}</p>
      </div>
    </ConfirmDialogShell>
  );
};

export const FileManagerMoveConflictModal: React.FC<FileManagerModalProps> = ({ page }) => {
  const conflict = page.moveConflict;
  if (!conflict) {
    return null;
  }

  return (
    <ReplaceConfirmModal
      entryName={conflict.entryName}
      destinationName={getFileManagerEntryName(conflict.destinationParentPath) || conflict.destinationParentPath}
      busy={page.isResolvingMoveConflict}
      error={page.actionError}
      onClose={page.closeMoveConflictModal}
      onConfirm={() => { void page.confirmMoveOverwrite(conflict); }}
    />
  );
};

export const FileManagerProjectRootWarningModal: React.FC<FileManagerModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  if (!page.showProjectRootWarning) {
    return null;
  }

  return (
    <ConfirmDialogShell
      size="md"
      title={t('fileManager.dialog.projectRootTitle')}
      tone="default"
      icon={<AlertTriangle className="h-4 w-4" />}
      iconToneClassName="text-amber-600"
      onClose={page.cancelProjectScope}
      onConfirm={page.confirmProjectScope}
      cancelLabel={t('fileManager.dialog.projectRootStay')}
      confirmLabel={t('fileManager.dialog.projectRootContinue')}
      confirmIcon={<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />}
      confirmIntent="primary"
    >
      <div className={cn('space-y-2 text-sm', TEXT_DEFAULT_CLASS)}>
        <p className={cn('font-semibold', TEXT_STRONG_CLASS)}>{t('fileManager.dialog.projectRootLead')}</p>
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('fileManager.dialog.projectRootHelp')}</p>
        <p className="text-xs text-amber-700">
          {interpolateOperationsTemplate(t('fileManager.dialog.projectRootWarning'), { paths: '' })}
          <bdi dir="ltr" className="font-mono">{BLOCKED_PROJECT_PATHS}</bdi>
        </p>
      </div>
    </ConfirmDialogShell>
  );
};

export const FileManagerZipCreateModal: React.FC<FileManagerModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  if (!page.zipCreateMode) {
    return null;
  }

  return (
    <NameFormModal
      title={t(page.zipCreateMode === 'folder' ? 'fileManager.dialog.newZipFolder' : 'fileManager.dialog.newZipFile')}
      icon={<Plus className="h-4 w-4 shrink-0 text-sky-600" />}
      inputId="file-manager-zip-create-name"
      label={t('fileManager.dialog.name')}
      value={page.zipCreateName}
      onChange={page.setZipCreateName}
      placeholder={page.zipCreateMode === 'folder' ? 'my-folder' : 'notes.txt'}
      error={page.actionError}
      busy={page.isCreatingZipEntry}
      submitLabel={t('actions.create')}
      submitIcon={<Plus className="h-3.5 w-3.5" />}
      onClose={page.closeZipCreateModal}
      onSubmit={() => { void page.submitZipCreate(); }}
    />
  );
};

export const FileManagerZipRenameModal: React.FC<FileManagerModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  if (!page.zipRenameTarget) {
    return null;
  }

  return (
    <NameFormModal
      title={t('fileManager.dialog.renameZip')}
      icon={<Pencil className="h-4 w-4 shrink-0 text-sky-600" />}
      inputId="file-manager-zip-rename-name"
      label={t('fileManager.dialog.newName')}
      value={page.zipRenameName}
      onChange={page.setZipRenameName}
      error={page.actionError}
      busy={page.isRenamingZipEntry}
      submitLabel={t('fileManager.dialog.rename')}
      submitIcon={<Pencil className="h-3.5 w-3.5" />}
      onClose={page.closeZipRenameModal}
      onSubmit={() => { void page.submitZipRename(); }}
    />
  );
};

export const FileManagerZipDeleteModal: React.FC<FileManagerModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  if (!page.zipDeleteTarget) {
    return null;
  }

  const isDirectory = page.zipDeleteTarget.kind === 'directory';

  return (
    <ConfirmDialogShell
      size="md"
      title={t(isDirectory ? 'fileManager.dialog.deleteFolderTitle' : 'fileManager.dialog.deleteFileTitle')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={page.closeZipDeleteModal}
      onConfirm={() => { void page.submitZipDelete(); }}
      confirmLabel={t('actions.delete')}
      confirmingLabel={t('actions.deleting')}
      confirmIntent="destructive"
      isConfirming={page.isDeletingZipEntry}
      error={page.actionError}
    >
      <DestructiveConfirmBody
        question={t(isDirectory ? 'fileManager.dialog.deleteZipFolderQuestion' : 'fileManager.dialog.deleteZipFileQuestion')}
        entityName={page.zipDeleteTarget.name}
        warning={isDirectory ? t('fileManager.dialog.deleteFolderWarning') : undefined}
      />
    </ConfirmDialogShell>
  );
};

export const FileManagerZipMoveConflictModal: React.FC<FileManagerModalProps> = ({ page }) => {
  if (!page.zipMoveConflict) {
    return null;
  }

  return (
    <ReplaceConfirmModal
      entryName={page.zipMoveConflict.entryName}
      busy={page.isResolvingZipMoveConflict}
      error={page.actionError}
      onClose={page.closeZipMoveConflictModal}
      onConfirm={() => { void page.confirmZipMoveOverwrite(); }}
    />
  );
};
