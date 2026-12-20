import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FolderPlus, Loader2, Trash2, X } from 'lucide-react';
import { useCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import {
  AppButton,
  AppSearchBox,
  ConfirmDialogShell,
  DestructiveConfirmBody,
  ICON_ACTION_BUTTON_MD_CLASS,
  ICON_ACTION_BUTTON_SM_CLASS,
  ICON_ACTION_CANCEL_CLASS,
  ICON_ACTION_DELETE_CLASS,
} from '../../shared/ui';
import {
  TEXT_DEFAULT_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
  BORDER_DEFAULT_CLASS,
} from '../../shared/ui/neutralTones';
import {
  useDeleteSqlConsoleCollectionMutation,
  useDeleteSqlConsoleFolderMutation,
  useDeleteSqlConsoleScriptMutation,
  useSqlConsoleCollectionsQuery,
  useSqlConsoleFoldersQuery,
  useSqlConsoleScriptsQuery,
  useSqlConsoleUncategorizedScriptsQuery,
  type SqlConsoleCollection,
  type SqlConsoleFolder,
  type SqlConsoleScript,
} from '../../shared/api/queries/sql-console';
import { isSqlConsoleGeneralCollection } from '../../shared/api/contracts/sql-console';

type PendingDelete =
  | { kind: 'script'; id: string; collectionId: string | null; name: string }
  | { kind: 'folder'; id: string; collectionId: string; name: string }
  | { kind: 'collection'; id: string; name: string };

type RequestDelete = (target: PendingDelete) => void;

/** Row action: hidden until the row is hovered or focused; always shown on touch (no hover). */
const ROW_ACTION_REVEAL_CLASS =
  'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100';

function RowAction({
  label,
  tone,
  onClick,
  children,
}: {
  label: string;
  tone: 'delete' | 'neutral';
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <AppButton
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        ICON_ACTION_BUTTON_MD_CLASS,
        tone === 'delete' ? ICON_ACTION_DELETE_CLASS : ICON_ACTION_CANCEL_CLASS,
        ROW_ACTION_REVEAL_CLASS,
      )}
    >
      {children}
    </AppButton>
  );
}

const TREE_ROW_CLASS = 'group flex min-h-7 items-center gap-1 rounded px-1 hover:bg-slate-200/60';
const TREE_TOGGLE_CLASS = 'flex min-w-0 flex-1 items-center gap-1 self-stretch text-start';

type SqlConsoleSidebarProps = {
  onOpenScript: (script: SqlConsoleScript) => void;
  onNewCollection: () => void;
  onNewFolder: (collectionId: string, parentFolderId: string | null) => void;
  revealCollectionId?: string | null;
};

function ScriptRow({
  script,
  depth,
  onOpenScript,
  onRequestDelete,
}: {
  script: SqlConsoleScript;
  depth: number;
  onOpenScript: (script: SqlConsoleScript) => void;
  onRequestDelete: RequestDelete;
}) {
  const t = useCultureT();
  return (
    <div className={TREE_ROW_CLASS} style={{ paddingInlineStart: depth > 0 ? 16 : 4 }}>
      <button type="button" onClick={() => onOpenScript(script)} className={TREE_TOGGLE_CLASS}>
        <span className={`truncate text-xs ${TEXT_SECONDARY_CLASS}`}>{script.name}</span>
      </button>
      <RowAction
        label={t('sqlConsole.sidebar.deleteScript')}
        tone="delete"
        onClick={() => onRequestDelete({ kind: 'script', id: script.id, collectionId: script.collectionId, name: script.name })}
      >
        <Trash2 aria-hidden className="h-3.5 w-3.5" />
      </RowAction>
    </div>
  );
}

function FolderTree({
  collectionId,
  folders,
  scripts,
  parentFolderId,
  depth,
  search,
  expandedFolderIds,
  onToggleFolder,
  onOpenScript,
  onRequestDelete,
}: {
  collectionId: string;
  folders: SqlConsoleFolder[];
  scripts: SqlConsoleScript[];
  parentFolderId: string | null;
  depth: number;
  search: string;
  expandedFolderIds: Set<string>;
  onToggleFolder: (id: string) => void;
  onOpenScript: (script: SqlConsoleScript) => void;
  onRequestDelete: RequestDelete;
}) {
  const t = useCultureT();
  const childFolders = folders.filter((folder) => folder.parentFolderId === parentFolderId);
  const childScripts = scripts
    .filter((script) => script.folderId === parentFolderId)
    .filter((script) => !search || script.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div style={{ paddingInlineStart: depth > 0 ? 12 : 0 }}>
      {childFolders.map((folder) => {
        const expanded = expandedFolderIds.has(folder.id);
        return (
          <div key={folder.id}>
            <div className={TREE_ROW_CLASS}>
              <button type="button" aria-expanded={expanded} onClick={() => onToggleFolder(folder.id)} className={TREE_TOGGLE_CLASS}>
                {expanded ? <ChevronDown aria-hidden className={`h-3 w-3 shrink-0 ${TEXT_SUBTLE_CLASS}`} /> : <ChevronRight aria-hidden className={`h-3 w-3 shrink-0 rtl:-scale-x-100 ${TEXT_SUBTLE_CLASS}`} />}
                <span className={`truncate text-xs ${TEXT_DEFAULT_CLASS}`}>{folder.name}</span>
              </button>
              <RowAction
                label={t('sqlConsole.sidebar.deleteFolder')}
                tone="delete"
                onClick={() => onRequestDelete({ kind: 'folder', id: folder.id, collectionId, name: folder.name })}
              >
                <Trash2 aria-hidden className="h-3.5 w-3.5" />
              </RowAction>
            </div>
            {expanded ? (
              <FolderTree
                collectionId={collectionId}
                folders={folders}
                scripts={scripts}
                parentFolderId={folder.id}
                depth={depth + 1}
                search={search}
                expandedFolderIds={expandedFolderIds}
                onToggleFolder={onToggleFolder}
                onOpenScript={onOpenScript}
                onRequestDelete={onRequestDelete}
              />
            ) : null}
          </div>
        );
      })}
      {childScripts.map((script) => (
        <ScriptRow key={script.id} script={script} depth={depth} onOpenScript={onOpenScript} onRequestDelete={onRequestDelete} />
      ))}
    </div>
  );
}

function CollectionNode({
  collection,
  expanded,
  onToggle,
  search,
  onOpenScript,
  onNewFolder,
  onRequestDelete,
}: {
  collection: SqlConsoleCollection;
  expanded: boolean;
  onToggle: () => void;
  search: string;
  onOpenScript: (script: SqlConsoleScript) => void;
  onNewFolder: (collectionId: string, parentFolderId: string | null) => void;
  onRequestDelete: RequestDelete;
}) {
  const t = useCultureT();
  const foldersQuery = useSqlConsoleFoldersQuery(expanded ? collection.id : null);
  const scriptsQuery = useSqlConsoleScriptsQuery(expanded ? collection.id : null);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(new Set());

  const toggleFolder = (id: string) => {
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  return (
    <div>
      <div className={TREE_ROW_CLASS}>
        <button type="button" aria-expanded={expanded} onClick={onToggle} className={TREE_TOGGLE_CLASS}>
          {expanded ? <ChevronDown aria-hidden className={`h-3 w-3 shrink-0 ${TEXT_SUBTLE_CLASS}`} /> : <ChevronRight aria-hidden className={`h-3 w-3 shrink-0 rtl:-scale-x-100 ${TEXT_SUBTLE_CLASS}`} />}
          <span className={`truncate text-xs font-semibold ${TEXT_STRONG_CLASS}`}>
            {isSqlConsoleGeneralCollection(collection) ? t('sqlConsole.sidebar.generalCollection') : collection.name}
          </span>
        </button>
        <RowAction label={t('sqlConsole.sidebar.newFolder')} tone="neutral" onClick={() => onNewFolder(collection.id, null)}>
          <FolderPlus aria-hidden className="h-3.5 w-3.5" />
        </RowAction>
        {isSqlConsoleGeneralCollection(collection) ? null : (
          <RowAction
            label={t('sqlConsole.sidebar.deleteCollection')}
            tone="delete"
            onClick={() => onRequestDelete({ kind: 'collection', id: collection.id, name: collection.name })}
          >
            <Trash2 aria-hidden className="h-3.5 w-3.5" />
          </RowAction>
        )}
      </div>
      {expanded ? (
        foldersQuery.isLoading || scriptsQuery.isLoading ? (
          <p className={`ps-4 text-xs ${TEXT_SUBTLE_CLASS}`}>{t('sqlConsole.sidebar.loading')}</p>
        ) : (
          <FolderTree
            collectionId={collection.id}
            folders={foldersQuery.data ?? []}
            scripts={scriptsQuery.data ?? []}
            parentFolderId={null}
            depth={1}
            search={search}
            expandedFolderIds={expandedFolderIds}
            onToggleFolder={toggleFolder}
            onOpenScript={onOpenScript}
            onRequestDelete={onRequestDelete}
          />
        )
      ) : null}
    </div>
  );
}

export const SqlConsoleSidebar: React.FC<SqlConsoleSidebarProps> = ({
  onOpenScript,
  onNewCollection,
  onNewFolder,
  revealCollectionId = null,
}) => {
  const t = useCultureT();
  const collectionsQuery = useSqlConsoleCollectionsQuery();
  const uncategorizedQuery = useSqlConsoleUncategorizedScriptsQuery();
  const [search, setSearch] = useState('');
  const [expandedCollectionIds, setExpandedCollectionIds] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteScriptMutation = useDeleteSqlConsoleScriptMutation();
  const deleteFolderMutation = useDeleteSqlConsoleFolderMutation();
  const deleteCollectionMutation = useDeleteSqlConsoleCollectionMutation();
  const isDeleting = deleteScriptMutation.isPending || deleteFolderMutation.isPending || deleteCollectionMutation.isPending;

  const requestDelete: RequestDelete = (target) => {
    setDeleteError(null);
    setPendingDelete(target);
  };

  const closeDelete = () => {
    if (isDeleting) return;
    setPendingDelete(null);
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    try {
      if (pendingDelete.kind === 'script') {
        await deleteScriptMutation.mutateAsync({ id: pendingDelete.id, collectionId: pendingDelete.collectionId });
      } else if (pendingDelete.kind === 'folder') {
        await deleteFolderMutation.mutateAsync({ id: pendingDelete.id, collectionId: pendingDelete.collectionId });
      } else {
        await deleteCollectionMutation.mutateAsync(pendingDelete.id);
      }
      setPendingDelete(null);
    } catch (error) {
      setDeleteError(error instanceof Error && error.message ? error.message : t('sqlConsole.delete.failed'));
    }
  };

  const deleteTitleKey = pendingDelete
    ? ({ script: 'sqlConsole.sidebar.deleteScript', folder: 'sqlConsole.sidebar.deleteFolder', collection: 'sqlConsole.sidebar.deleteCollection' } as const)[pendingDelete.kind]
    : null;
  const deleteQuestionKey = pendingDelete
    ? ({ script: 'sqlConsole.delete.scriptQuestion', folder: 'sqlConsole.delete.folderQuestion', collection: 'sqlConsole.delete.collectionQuestion' } as const)[pendingDelete.kind]
    : null;

  useEffect(() => {
    if (!revealCollectionId) {
      return;
    }
    setExpandedCollectionIds((prev) => {
      if (prev.has(revealCollectionId)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(revealCollectionId);
      return next;
    });
  }, [revealCollectionId]);

  const collections = useMemo(() => {
    const items = collectionsQuery.data ?? [];
    if (!search) return items;
    return items.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));
  }, [collectionsQuery.data, search]);

  const uncategorizedScripts = useMemo(() => {
    const items = uncategorizedQuery.data ?? [];
    if (!search) return items;
    return items.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));
  }, [uncategorizedQuery.data, search]);

  const toggleCollection = (id: string) => {
    setExpandedCollectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  return (
    <aside className={`flex h-full min-h-0 w-full flex-col overflow-hidden border-e ${BORDER_DEFAULT_CLASS} bg-slate-50/40`}>
      <AppSearchBox
        value={search}
        onChange={setSearch}
        placeholder={t('sqlConsole.sidebar.searchPlaceholder')}
        ariaLabel={t('sqlConsole.sidebar.searchAriaLabel')}
        trailing={(
          <AppButton
            type="button"
            aria-label={t('sqlConsole.sidebar.newCollection')}
            className={cn(ICON_ACTION_BUTTON_SM_CLASS, ICON_ACTION_CANCEL_CLASS, 'shrink-0')}
            onClick={onNewCollection}
          >
            <FolderPlus aria-hidden className="h-3.5 w-3.5" strokeWidth={1.5} />
          </AppButton>
        )}
      />
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {collectionsQuery.isLoading && uncategorizedQuery.isLoading ? (
          <p className={`p-2 text-xs ${TEXT_SUBTLE_CLASS}`}>{t('sqlConsole.sidebar.loading')}</p>
        ) : collections.length === 0 && uncategorizedScripts.length === 0 ? (
          <p className={`p-2 text-xs ${TEXT_SUBTLE_CLASS}`}>{t('sqlConsole.sidebar.empty')}</p>
        ) : (
          <div className="flex flex-col gap-0.5">
            {uncategorizedScripts.map((script) => (
              <ScriptRow key={script.id} script={script} depth={0} onOpenScript={onOpenScript} onRequestDelete={requestDelete} />
            ))}
            {collections.map((collection) => (
              <CollectionNode
                key={collection.id}
                collection={collection}
                expanded={expandedCollectionIds.has(collection.id)}
                onToggle={() => toggleCollection(collection.id)}
                search={search}
                onOpenScript={onOpenScript}
                onNewFolder={onNewFolder}
                onRequestDelete={requestDelete}
              />
            ))}
          </div>
        )}
      </div>
      {pendingDelete && deleteTitleKey && deleteQuestionKey ? (
        <ConfirmDialogShell
          size="md"
          title={t(deleteTitleKey)}
          icon={<Trash2 className="h-4 w-4" />}
          onClose={closeDelete}
          closeOnEscape={!isDeleting}
          error={deleteError}
          footer={(
            <>
              <AppButton intent="cancel" size="sm" onClick={closeDelete} disabled={isDeleting}>
                <X className="h-3.5 w-3.5" />
                {t('actions.cancel')}
              </AppButton>
              <AppButton intent="destructive" size="sm" disabled={isDeleting} onClick={() => void confirmDelete()}>
                {isDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                {t('actions.delete')}
              </AppButton>
            </>
          )}
        >
          <DestructiveConfirmBody
            question={t(deleteQuestionKey)}
            warning={t('sqlConsole.delete.cannotBeUndone')}
            entityName={pendingDelete.name}
          />
        </ConfirmDialogShell>
      ) : null}
    </aside>
  );
};
