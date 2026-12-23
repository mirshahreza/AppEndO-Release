import React, { useState } from 'react';
import { Download, FileText, Trash2, X } from 'lucide-react';
import { useCulture } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { RoleRecord } from '../../../shared/api/contracts/roles/types';
import { DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES, type DocumentRecord, type DocumentScope } from '../../../shared/api/contracts/documents/types';
import {
  DocumentUploadError,
  useDeleteDocumentMutation,
  useDocumentsQuery,
  useUploadDocumentMutation,
} from '../../../shared/api/queries/documents';
import { useRolesListQuery } from '../../../shared/api/queries/roles';
import { AppButton, ConfirmDialogShell, CreateEditModalShell, DestructiveConfirmBody, QueryErrorPanel } from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, DIVIDE_SUBTLE_CLASS, TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { FileMediaInput } from '../../../shared/ui/file-media-input/FileMediaInput';
import { ToolbarFilterSelect } from '../../../shared/ui/ToolbarFilterSelect';
import { UiTabs } from '../../../shared/ui/UiTabs';

/**
 * #203 — the documents the assistant searches and reads for the signed-in user: their own, with
 * the files it made for them, and the organization's, which an administrator adds and opens to
 * everyone or to some roles.
 */

const UPLOAD_ERRORS: Readonly<Record<number, string>> = {
  409: 'endo.documents.full', 413: 'endo.documents.rejected', 415: 'endo.documents.rejected', 422: 'endo.documents.unreadable',
};
/** A chosen file is sent at once, so none stays in the field. */
const NO_FILES: File[] = [];

const DocumentRow: React.FC<{ document: DocumentRecord; onDelete: (document: DocumentRecord) => void }> = ({ document, onDelete }) => {
  const { t, locale, calendar } = useCulture();
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', calendar }).format(new Date(document.createdAt));
  return (
    <li className="flex items-start gap-2 px-3 py-2" data-testid="document-row">
      <div className={cn('min-w-0 flex-1 text-xs', TEXT_STRONG_CLASS)}>
        <p className="break-words text-sm font-semibold" dir="auto">{document.title}</p>
        <p className={cn('break-words', TEXT_MUTED_CLASS)}><bdi>{document.fileName}</bdi>{' · '}<bdi>{day}</bdi></p>
        {document.roles !== undefined ? (
          <p className={TEXT_MUTED_CLASS}>
            {t('endo.documents.readers')} {document.roles ? <bdi>{document.roles.join(', ')}</bdi> : t('endo.documents.everyone')}
          </p>
        ) : null}
        {document.isCut ? <p className="text-amber-700">{t('endo.documents.isCut')}</p> : null}
      </div>
      <AppButton
        intent="secondary"
        size="icon-sm"
        aria-label={t('endo.documents.downloadNamed').replace('{title}', () => document.title)}
        title={t('endo.documents.download')}
        onClick={() => { window.open(document.url, '_blank', 'noopener'); }}
      >
        <Download className="h-3.5 w-3.5 text-sky-600" />
      </AppButton>
      {document.canDelete ? (
        <AppButton
          intent="secondary"
          size="icon-sm"
          aria-label={t('endo.documents.deleteNamed').replace('{title}', () => document.title)}
          title={t('endo.documents.delete')}
          onClick={() => onDelete(document)}
        >
          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
        </AppButton>
      ) : null}
    </li>
  );
};

const DocumentList: React.FC<{ scope: DocumentScope; isAdmin: boolean; onDelete: (document: DocumentRecord) => void }> = ({ scope, isAdmin, onDelete }) => {
  const { t } = useCulture();
  const query = useDocumentsQuery();
  const upload = useUploadDocumentMutation();
  const mayAdd = scope === 'personal' || isAdmin;
  const picksRoles = scope === 'organization' && isAdmin;
  const rolesQuery = useRolesListQuery({ enabled: picksRoles });
  const allRoles = rolesQuery.data as RoleRecord[] | undefined;
  const [roles, setRoles] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = async (file: File): Promise<void> => {
    setError(null);
    try {
      await upload.mutateAsync({ file, scope, roles: picksRoles ? roles.split(',').filter(Boolean) : [] });
    } catch (failure) {
      setError(t((failure instanceof DocumentUploadError && UPLOAD_ERRORS[failure.status]) || 'endo.documents.uploadFailed'));
    }
  };

  const documents = (query.data ?? []).filter((document) => document.scope === scope);
  return (
    <div className="flex flex-col gap-3">
      <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(`endo.documents.${scope}Hint`)}</p>
      {mayAdd ? (
        <div className="flex flex-col items-start gap-2">
          {picksRoles ? (
            <ToolbarFilterSelect
              multiple
              value={roles}
              options={(allRoles ?? []).map((role) => ({ value: role.name, label: role.name }))}
              onChange={setRoles}
              ariaLabel={t('endo.documents.readers')}
              hint={t('endo.documents.readersHint')}
              allLabel={t('endo.documents.everyone')}
            />
          ) : null}
          {/* Without the roles there is nothing to choose from, and the file would be open to everyone. */}
          {upload.isPending || (picksRoles && !allRoles) ? (
            <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t(upload.isPending ? 'endo.documents.uploading' : 'endo.grants.loading')}</p>
          ) : (
            <FileMediaInput
              preset="button"
              files={NO_FILES}
              accept={DOCUMENT_ACCEPT}
              maxCount={1}
              maxSizeMb={DOCUMENT_MAX_BYTES / 1024 / 1024}
              onFilesChange={(files) => { if (files[0]) void add(files[0]); }}
              onStateChange={(state) => { if (state === 'rejected') setError(t('endo.documents.rejected')); }}
            />
          )}
        </div>
      ) : null}
      {error ? <p className="text-xs text-rose-600" role="alert">{error}</p> : null}
      {query.isLoading ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.grants.loading')}</p> : null}
      {query.isError ? (
        <QueryErrorPanel message={t('endo.documents.loadFailed')} onRetry={() => { void query.refetch(); }} isRetrying={query.isFetching} />
      ) : null}
      {query.data && documents.length === 0 ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.documents.empty')}</p> : null}
      {documents.length > 0 ? (
        <ul className={cn('flex flex-col divide-y rounded border', DIVIDE_SUBTLE_CLASS, BORDER_DEFAULT_CLASS)}>
          {documents.map((document) => <DocumentRow key={document.id} document={document} onDelete={onDelete} />)}
        </ul>
      ) : null}
    </div>
  );
};

export const MyDocumentsDialog: React.FC<{ open: boolean; isAdmin: boolean; onClose: () => void }> = ({ open, isAdmin, onClose }) => {
  const { t } = useCulture();
  const remove = useDeleteDocumentMutation();
  const [asked, setAsked] = useState<DocumentRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!open) return null;

  const confirm = async (document: DocumentRecord): Promise<void> => {
    setError(null);
    try {
      await remove.mutateAsync(document.id);
      setAsked(null);
    } catch {
      setError(t('endo.documents.deleteFailed'));
    }
  };
  const list = (scope: DocumentScope) => <DocumentList scope={scope} isAdmin={isAdmin} onDelete={(document) => { setError(null); setAsked(document); }} />;

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={t('endo.documents.title')}
      title={(
        <span className="flex items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-sky-600" aria-hidden />
          {t('endo.documents.title')}
        </span>
      )}
      subtitle={t('endo.documents.hint')}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      <UiTabs
        ariaLabel={t('endo.documents.title')}
        items={[
          { id: 'personal', label: t('endo.documents.personalTab'), content: list('personal') },
          { id: 'organization', label: t('endo.documents.organizationTab'), content: list('organization') },
        ]}
      />
      {asked ? (
        <ConfirmDialogShell
          size="sm"
          title={t('endo.documents.delete')}
          icon={<Trash2 className="h-4 w-4" />}
          confirmIntent="destructive"
          cancelLabel={t('actions.cancel')}
          confirmLabel={t('endo.documents.delete')}
          confirmingLabel={t('endo.documents.deleting')}
          isConfirming={remove.isPending}
          error={error}
          onConfirm={() => { void confirm(asked); }}
          onClose={() => { setError(null); setAsked(null); }}
        >
          <DestructiveConfirmBody question={t('endo.documents.deleteQuestion')} warning={t('endo.documents.deleteWarning')} entityName={asked.title} />
        </ConfirmDialogShell>
      ) : null}
    </CreateEditModalShell>
  );
};
