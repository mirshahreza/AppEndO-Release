import React from 'react';
import { Copy, Loader2, Pencil, Plus, Save, Settings, X } from 'lucide-react';
import { AccessControlModal, AppButton, AppToast, CatalogTagsField, ChatDescriptionSection, CreateEditModalShell, DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS, FormField, ServerFunctionHooksModal, ServerFunctionSettingsForm, UiInput, UiSegmentedControl } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { ServerFunctionsPageState } from '../hooks/useServerFunctionsPage';
import { buildServerFunctionCatalogPath } from '../lib/duplicateServerFunctionIdentity';
import { sanitizeLatinSlugInput } from '../../../shared/lib/latinSlug';
import { ServerFunctionsLayout } from './ServerFunctionsLayout';
import { SandboxEditorPanel } from './ServerFunctionWorkspacePanel';
import { isPackageServerFunction } from '../../../shared/api/contracts/server-functions/packageFunctions';
import type { ServerFunctionMetadataJson } from '../../../shared/api/contracts/server-functions/types';
import { resolvePackageBadgeLabel } from '../../../shared/packages/packageBadgeLabel';
import { ServerFunctionDeleteModal } from './ServerFunctionDeleteModal';
import { ServerFunctionUnusedDialog } from './ServerFunctionUnusedDialog';
import { useOpenStudioPage } from '../../../shared/ui/shell/useOpenStudioPage';
import { useServerFunctionEditorShellHeader } from '../hooks/useServerFunctionEditorShellHeader';
import {
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

function renderServerFunctionWorkspace(page: ServerFunctionsPageState) {
  return <SandboxEditorPanel page={page} />;
}

export function ServerFunctionsPageView({ page }: { page: ServerFunctionsPageState }) {
  const t = useCultureT();
  const openStudioPage = useOpenStudioPage();
  const {
    functions,
    activeId, setActiveId, activeFn, draftFn, setDraftFn,
    persistEdgeState, updateActiveFunction,
    isCreateOpen, setIsCreateOpen, isSettingsOpen, settingsTarget, closeSettingsDialog, updateSettingsTarget, saveSettingsFromList, isSavingSettings,
    isAccessOpen, accessTarget, closeAccessDialog, updateAccessTargetControl, saveAccessFromList, isSavingAccess, accessError, setAccessError,
    isHooksOpen, setIsHooksOpen,
    newFuncName, setNewFuncName, newFuncTags, setNewFuncTags, newFuncMethod, setNewFuncMethod, handleCreateFunction,
    newFuncChatDescription, setNewFuncChatDescription, buildNewFunctionDraftItem,
    globalDefaultVMMode, globalDefaultRAM, globalDefaultTimeout,
    idToDelete, setIdToDelete, confirmDelete, deleteError, isDeleting,
    toast,
    isDuplicateOpen, duplicateSource,
    duplicateName, setDuplicateName, duplicateTags, setDuplicateTags, duplicateError,
    closeDuplicateDialog, confirmDuplicateToDraft, isDuplicating,
    isRenameOpen, renameSource, renameName, setRenameName, renameTags, setRenameTags, renameError,
    closeRenameDialog, confirmRenameFromList, isRenaming,
    editSlugFromUrl, isNewDraftRoute,
    createError, isCreating, settingsError, setSettingsError,
  } = page;
  const [isSavingEditorSettings, setIsSavingEditorSettings] = React.useState(false);
  const [isSavingEditorAccess, setIsSavingEditorAccess] = React.useState(false);

  useServerFunctionEditorShellHeader({
    enabled: Boolean(editSlugFromUrl),
  });

  return (
    <div className={cn('flex h-full w-full flex-col', SURFACE_BG_CLASS)} id="server-functions-page-wrapper">
      {toast ? <AppToast type={toast.type} text={toast.text} /> : null}

      <ServerFunctionsLayout
        page={page}
        workspace={renderServerFunctionWorkspace(page)}
        onOpenUnusedFunctions={() => page.setIsUnusedFunctionsDialogOpen(true)}
        onOpenDevReference={() => openStudioPage('dev-reference')}
      />

      <ServerFunctionUnusedDialog
        open={page.isUnusedFunctionsDialogOpen}
        onClose={() => page.setIsUnusedFunctionsDialogOpen(false)}
        onDeleteFunction={page.handleDeleteFunction}
        isDeleteBusy={Boolean(page.idToDelete)}
      />

      {isCreateOpen ? (
        <CreateEditModalShell
          size="md"
          ariaLabel={t('serverFunctions.create.title')}
          title={(
            <span className="flex items-center gap-2">
              <Plus className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
              {t('serverFunctions.create.title')}
            </span>
          )}
          onClose={() => { if (!isCreating) setIsCreateOpen(false); }}
          footer={(
            <>
              <AppButton intent="cancel" size="sm" disabled={isCreating} onClick={() => setIsCreateOpen(false)}>
                <X className="h-3.5 w-3.5" />
                {t('actions.cancel')}
              </AppButton>
              <AppButton intent="primary" size="sm" onClick={handleCreateFunction} disabled={!newFuncName.trim() || isCreating}>
                {isCreating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                {t(isCreating ? 'serverFunctions.dialog.creating' : 'serverFunctions.create.submit')}
              </AppButton>
            </>
          )}
        >
          <div className="space-y-4">
              {createError ? (
                <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{createError}</bdi></p>
              ) : null}
              <FormField label={t('serverFunctions.httpMethod')}>
                <UiSegmentedControl
                  ariaLabel={t('serverFunctions.httpMethod')}
                  width="fit"
                  selectedKey={newFuncMethod}
                  onSelectionChange={(key) => setNewFuncMethod(key as typeof newFuncMethod)}
                  items={(['GET', 'POST', 'PUT', 'DELETE'] as const).map((method) => ({ id: method, label: method }))}
                />
              </FormField>

              <FormField label={t('serverFunctions.routeName.label')} required>
                <UiInput
                  size="sm"
                  aiAssist={false}
                  dir={newFuncName ? 'ltr' : undefined}
                  placeholder={t('serverFunctions.routeName.placeholder')}
                  value={newFuncName}
                  onChange={(e) => setNewFuncName(sanitizeLatinSlugInput(e.target.value))}
                  ariaLabel={t('serverFunctions.routeName.label')}
                  className={cn('font-normal', newFuncName && 'font-mono')}
                />
              </FormField>

              <CatalogTagsField
                value={newFuncTags}
                onChange={setNewFuncTags}
                placeholder={t('serverFunctions.dialog.tagsPlaceholder')}
              />

              <div className="ps-[4px]">
                <span className={cn('text-xs font-semibold block', TEXT_MUTED_CLASS)}>{t('serverFunctions.previewEndpoint')}</span>
                <span className={cn('text-xs font-mono font-semibold', TEXT_DEFAULT_CLASS)}>
                  <bdi dir="ltr">{newFuncMethod} {buildServerFunctionCatalogPath(newFuncName)}</bdi>
                </span>
              </div>

              <ChatDescriptionSection
                value={newFuncChatDescription}
                onChange={setNewFuncChatDescription}
                buildDraftRequest={() => {
                  const item = buildNewFunctionDraftItem();
                  return item ? { kind: 'server-function', item: { ...item } } : null;
                }}
                disabled={!newFuncName.trim()}
              />
            </div>
        </CreateEditModalShell>
      ) : null}

      {isDuplicateOpen && duplicateSource ? (
        <CreateEditModalShell
          size="md"
          ariaLabel={t('serverFunctions.duplicate.title')}
          title={(
            <span className="flex items-center gap-2">
              <Copy className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
              {t('serverFunctions.duplicate.title')}
            </span>
          )}
          onClose={isDuplicating ? () => undefined : closeDuplicateDialog}
          closeOnEscape={false}
          footer={(
            <>
              <AppButton intent="cancel" size="sm" disabled={isDuplicating} onClick={closeDuplicateDialog}>
                <X className="h-3.5 w-3.5" />
                {t('actions.cancel')}
              </AppButton>
              <AppButton
                intent="primary"
                size="sm"
                onClick={confirmDuplicateToDraft}
                disabled={!duplicateName.trim() || isDuplicating}
              >
                {isDuplicating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
                {isDuplicating ? t('serverFunctions.duplicate.duplicating') : t('serverFunctions.duplicate.submit')}
              </AppButton>
            </>
          )}
        >
          <div className="space-y-4">
            {duplicateError ? (
              <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{duplicateError}</bdi></p>
            ) : null}

            <div className="ps-[4px]">
              <span className={cn('text-xs font-semibold block', TEXT_MUTED_CLASS)}>{t('serverFunctions.source')}</span>
              <span className={cn('text-xs font-mono font-semibold', TEXT_DEFAULT_CLASS)}>
                <bdi dir="ltr">{duplicateSource.method} {duplicateSource.path}</bdi>
              </span>
            </div>

            <FormField label={t('columns.common.name')} required>
              <UiInput
                size="sm"
                aiAssist={false}
                dir={duplicateName ? 'ltr' : undefined}
                placeholder={t('serverFunctions.routeName.placeholder')}
                value={duplicateName}
                onChange={(e) => setDuplicateName(sanitizeLatinSlugInput(e.target.value))}
                ariaLabel={t('columns.common.name')}
                className={cn('font-normal', duplicateName && 'font-mono')}
              />
            </FormField>

            <CatalogTagsField
              value={duplicateTags}
              onChange={setDuplicateTags}
              placeholder={t('serverFunctions.dialog.tagsPlaceholder')}
            />

            <div className="ps-[4px]">
              <span className={cn('text-xs font-semibold block', TEXT_MUTED_CLASS)}>{t('serverFunctions.previewEndpoint')}</span>
              <span className={cn('text-xs font-mono font-semibold', TEXT_DEFAULT_CLASS)}>
                <bdi dir="ltr">{duplicateSource.method} {buildServerFunctionCatalogPath(duplicateName)}</bdi>
              </span>
            </div>
          </div>
        </CreateEditModalShell>
      ) : null}

      {isRenameOpen && renameSource ? (
        <CreateEditModalShell
          size="md"
          ariaLabel={t('serverFunctions.dialog.renameTitle')}
          title={(
            <span className="flex items-center gap-2">
              <Pencil className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
              {t('serverFunctions.dialog.renameTitle')}
            </span>
          )}
          onClose={isRenaming ? () => undefined : closeRenameDialog}
          closeOnEscape={false}
          footer={(
            <>
              <AppButton intent="cancel" size="sm" disabled={isRenaming} onClick={closeRenameDialog}>
                <X className="h-3.5 w-3.5" />
                {t('actions.cancel')}
              </AppButton>
              <AppButton
                intent="primary"
                size="sm"
                onClick={confirmRenameFromList}
                disabled={!renameName.trim() || isRenaming}
              >
                {isRenaming ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {t(isRenaming ? 'actions.saving' : 'actions.save')}
              </AppButton>
            </>
          )}
        >
          <div className="space-y-4">
            {renameError ? (
              <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{renameError}</bdi></p>
            ) : null}

            <FormField label={t('columns.common.name')} required>
              <UiInput
                size="sm"
                aiAssist={false}
                dir="ltr"
                value={renameName}
                onChange={(e) => setRenameName(sanitizeLatinSlugInput(e.target.value))}
                ariaLabel={t('columns.common.name')}
                className="font-mono font-normal"
              />
            </FormField>

            <CatalogTagsField
              value={renameTags}
              onChange={setRenameTags}
              placeholder={t('serverFunctions.dialog.tagsPlaceholder')}
            />

            <div className="ps-[4px]">
              <span className={cn('text-xs font-semibold block', TEXT_MUTED_CLASS)}>{t('serverFunctions.previewEndpoint')}</span>
              <span className={cn('text-xs font-mono font-semibold', TEXT_DEFAULT_CLASS)}>
                <bdi dir="ltr">{renameSource.method} {buildServerFunctionCatalogPath(renameName)}</bdi>
              </span>
            </div>
          </div>
        </CreateEditModalShell>
      ) : null}

      {/* ⚙️ FLOATING SETTINGS MODAL */}
      {isSettingsOpen && (() => {
        const targetFn = settingsTarget || activeFn || draftFn;
        const isListSettingsTarget = Boolean(settingsTarget)
          && (!editSlugFromUrl || !activeId || settingsTarget?.id !== activeId);
        const isBuiltInTarget = Boolean(
          settingsTarget?.isBuiltIn
          || (activeId && activeFn?.isBuiltIn && (!settingsTarget || settingsTarget.id === activeId)),
        );
        const isPackageTarget = Boolean(
          (settingsTarget && isPackageServerFunction(settingsTarget))
          || (activeId && activeFn && isPackageServerFunction(activeFn) && (!settingsTarget || settingsTarget.id === activeId)),
        );
        const packageSourceLabel = isPackageTarget
          ? resolvePackageBadgeLabel(settingsTarget ?? activeFn!)
          : null;
        const updateTarget = (updates: Partial<typeof targetFn>) => {
          if (settingsTarget) {
            updateSettingsTarget(updates);
          }
          if (activeId && (!settingsTarget || settingsTarget.id === activeId)) {
            updateActiveFunction(updates);
            return;
          }
          if (!activeId && !settingsTarget) {
            setDraftFn((prev) => ({ ...prev, ...updates }));
          }
        };
        const isSettingsBusy = isListSettingsTarget ? isSavingSettings : isSavingEditorSettings;
        const titlePath = settingsTarget?.path
          ?? (activeId
            ? (activeFn?.path ?? '')
            : `/api/${draftFn.folder ? `${draftFn.folder.trim().toLowerCase()}/` : ''}${draftFn.name ? draftFn.name.trim().toLowerCase().replace(/\s+/g, '-') : t('serverFunctions.unnamed')}`);

        return (
        <CreateEditModalShell
          size="3xl"
          shellClassName="min-h-[600px]"
          ariaLabel={`${t('dataStudio.functionApi.settingsTitle')} ${titlePath}`}
          title={(
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 sm:flex-nowrap">
              <span className="flex min-w-0 max-w-full items-center gap-2">
                <Settings className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
                <span className="min-w-0 truncate">{t('dataStudio.functionApi.settingsTitle')}</span>
              </span>
              <span className={cn(DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS, 'hidden shrink-0 sm:block')} aria-hidden="true" />
              <bdi dir="ltr" title={titlePath} className="min-w-0 max-w-full truncate font-mono font-semibold text-indigo-600">{titlePath}</bdi>
            </span>
          )}
          onClose={isSettingsBusy ? () => undefined : closeSettingsDialog}
          bodyClassName="space-y-6"
          footer={(
            <>
              <AppButton intent="cancel" size="sm" onClick={closeSettingsDialog} disabled={isSettingsBusy}>
                <X className="h-3.5 w-3.5" />
                {t('actions.cancel')}
              </AppButton>
              <AppButton
                intent="primary"
                size="sm"
                disabled={isSettingsBusy}
                onClick={async () => {
                  if (isListSettingsTarget) {
                    const saved = await saveSettingsFromList();
                    if (saved) {
                      closeSettingsDialog();
                    }
                    return;
                  }
                  setSettingsError(null);
                  setIsSavingEditorSettings(true);
                  const saved = await persistEdgeState();
                  setIsSavingEditorSettings(false);
                  if (saved) {
                    closeSettingsDialog();
                  } else {
                    setSettingsError(t('serverFunctions.dialog.settingsFailed'));
                  }
                }}
              >
                {isSettingsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {t(isSettingsBusy ? 'actions.saving' : 'serverFunctions.settings.save')}
              </AppButton>
            </>
          )}
        >

              {settingsError ? (
                <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{settingsError}</bdi></p>
              ) : null}
              <ServerFunctionSettingsForm
                targetFn={targetFn}
                updateTarget={(updates) => updateTarget(updates)}
                globalDefaultVMMode={globalDefaultVMMode}
                globalDefaultRAM={globalDefaultRAM}
                globalDefaultTimeout={globalDefaultTimeout}
                isBuiltInTarget={isBuiltInTarget}
                isPackageTarget={isPackageTarget}
                packageSourceLabel={packageSourceLabel}
                canToggleBuiltIn={!activeId && !settingsTarget}
                isBuiltInChecked={!!(settingsTarget?.isBuiltIn ?? (activeId ? activeFn?.isBuiltIn : draftFn.isBuiltIn))}
              />
              {!isBuiltInTarget && !isPackageTarget && targetFn.engineType !== 'DATA_API' ? (
                <ChatDescriptionSection
                  value={targetFn.metadataJson?.chatDescription}
                  onChange={(chatDescription) => updateTarget({
                    metadataJson: { ...(targetFn.metadataJson ?? {}), chatDescription },
                  })}
                  buildDraftRequest={() => ({
                    kind: 'server-function',
                    item: { ...targetFn, path: 'path' in targetFn && targetFn.path ? targetFn.path : titlePath },
                  })}
                />
              ) : null}
        </CreateEditModalShell>
        );
      })()}

      {isAccessOpen && (() => {
        const targetFn = accessTarget || activeFn || draftFn;
        const isListAccessTarget = Boolean(accessTarget)
          && (!editSlugFromUrl || !activeId || accessTarget?.id !== activeId);
        const isAccessBusy = isListAccessTarget ? isSavingAccess : isSavingEditorAccess;
        const updateTarget = (updates: Partial<typeof targetFn>) => {
          if (accessTarget && updates.accessControl) {
            updateAccessTargetControl(updates.accessControl);
          }
          if (activeId && (!accessTarget || accessTarget.id === activeId)) {
            updateActiveFunction(updates);
            return;
          }
          if (!activeId && !accessTarget) {
            setDraftFn((prev) => ({ ...prev, ...updates }));
          }
        };
        const titlePath = accessTarget?.path
          ?? (activeId
            ? (activeFn?.path ?? '')
            : `/api/${draftFn.folder ? `${draftFn.folder.trim().toLowerCase()}/` : ''}${draftFn.name ? draftFn.name.trim().toLowerCase().replace(/\s+/g, '-') : t('serverFunctions.unnamed')}`);

        return (
          <AccessControlModal
            open
            titlePath={titlePath}
            accessControl={targetFn.accessControl}
            disabled={isAccessBusy}
            isSaving={isAccessBusy}
            error={accessError}
            onClose={closeAccessDialog}
            onChange={(accessControl) => updateTarget({ accessControl })}
            onSave={async () => {
              if (isListAccessTarget) {
                const saved = await saveAccessFromList();
                if (saved) {
                  closeAccessDialog();
                }
                return;
              }
              setAccessError(null);
              setIsSavingEditorAccess(true);
              const saved = await persistEdgeState();
              setIsSavingEditorAccess(false);
              if (saved) {
                closeAccessDialog();
              } else {
                setAccessError(t('serverFunctions.dialog.accessFailed'));
              }
            }}
          />
        );
      })()}

      {isHooksOpen && (() => {
        const targetFn = activeFn || draftFn;
        const updateTarget = (updates: Partial<typeof targetFn>) => {
          if (activeId) {
            updateActiveFunction(updates);
            return;
          }
          setDraftFn((prev) => ({ ...prev, ...updates }));
        };
        const titlePath = activeId
          ? (activeFn?.path ?? '')
          : `/api/${draftFn.folder ? `${draftFn.folder.trim().toLowerCase()}/` : ''}${draftFn.name ? draftFn.name.trim().toLowerCase().replace(/\s+/g, '-') : t('serverFunctions.unnamed')}`;

        return (
          <ServerFunctionHooksModal
            open
            titlePath={titlePath}
            hooks={targetFn.hooks ?? {}}
            metadataJson={targetFn.metadataJson as ServerFunctionMetadataJson | null}
            onClose={() => setIsHooksOpen(false)}
            onChange={(hooks) => updateTarget({ hooks })}
            onSave={async () => {
              const saved = await persistEdgeState();
              if (saved) {
                setIsHooksOpen(false);
              }
            }}
          />
        );
      })()}

      <ServerFunctionDeleteModal
        target={functions.find((f) => f.id === idToDelete) ?? null}
        deleteError={deleteError}
        isDeleting={isDeleting}
        onCancel={() => setIdToDelete(null)}
        onConfirm={() => void confirmDelete()}
      />

    </div>
  );
}
