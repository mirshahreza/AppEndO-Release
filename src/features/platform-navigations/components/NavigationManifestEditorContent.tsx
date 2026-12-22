import React from 'react';
import { FolderPlus, Loader2, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton, FormField, QueryErrorPanel, ToolbarActionGroup, UiInput, UiSegmentedControl, type ToolbarActionItem } from '../../../shared/ui';
import {
  NAVIGATION_EDITOR_ID_CLASS,
  NAVIGATION_EDITOR_SIDE_PANEL_CLASS,
} from '../../../shared/platform-navigations/navigationConstants';
import { getNavigationItemAtPath } from '../lib/navigationTreeRows';
import type { NavigationEditorMode, NavigationManifestEditorModel } from '../hooks/useNavigationManifestEditor';
import { NavigationItemEditorPanel } from './NavigationItemEditorPanel';
import { NavigationManifestJsonEditor } from './NavigationManifestJsonEditor';
import { NavigationTreeEditor } from './NavigationTreeEditor';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

const PANEL_SECTION_LABEL_CLASS = `ps-[4px] text-xs font-semibold ${TEXT_MUTED_CLASS}`;

type NavigationManifestEditorContentProps = {
  editor: NavigationManifestEditorModel;
  footerActions?: React.ReactNode;
  /** Replaces the default navigation id display (e.g. portal identity bar). */
  navigationIdentity?: React.ReactNode;
  /** Actions of the host, shown after the tree actions in the same bar. */
  toolbarActions?: ToolbarActionItem[];
};

export const NavigationManifestEditorContent: React.FC<NavigationManifestEditorContentProps> = ({
  editor,
  footerActions,
  navigationIdentity,
  toolbarActions = [],
}) => {
  const t = useOptionalCultureT();
  const selectedRow = editor.selection;
  const selectedItem =
    selectedRow?.nodeKind === 'item' && editor.workingManifest
      ? getNavigationItemAtPath(
        editor.workingManifest.groups[selectedRow.groupIndex]!,
        selectedRow.itemPath,
      )
      : null;

  const treeActions: ToolbarActionItem[] = [
    {
      id: 'add-item',
      label: t('navigations.addItem'),
      icon: <Plus className="h-3.5 w-3.5" />,
      intent: 'secondary',
      priority: 'always',
      disabled: editor.editorMode !== 'tree',
      onClick: editor.editorActions.addItemAtSelection,
    },
    {
      id: 'add-group',
      label: t('navigations.addGroup'),
      icon: <FolderPlus className="h-3.5 w-3.5" />,
      intent: 'secondary',
      priority: 'high',
      disabled: editor.editorMode !== 'tree',
      onClick: editor.editorActions.addGroup,
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {editor.formError ? (
        <p role="alert" className="text-xs font-semibold text-rose-600">
          <bdi>{editor.formError}</bdi>
        </p>
      ) : null}

      {editor.isEditorBuiltIn ? (
        <p className="text-xs text-amber-700">{t('navigations.builtinReadOnlyBanner')}</p>
      ) : null}

      {editor.detailQuery.isError && !editor.workingManifest ? (
        <QueryErrorPanel
          message={t('navigations.editorLoadFailed')}
          onRetry={() => { void editor.detailQuery.refetch(); }}
          isRetrying={editor.detailQuery.isFetching}
        />
      ) : editor.detailQuery.isLoading || !editor.workingManifest ? (
        <div className={`flex flex-1 items-center justify-center gap-2 text-sm ${TEXT_MUTED_CLASS}`} role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          {t('navigations.loadingTree')}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">
            {navigationIdentity ?? (
              <div className={NAVIGATION_EDITOR_ID_CLASS} dir="ltr">
                <span className="truncate">{editor.workingManifest.id}</span>
              </div>
            )}

            <UiSegmentedControl
              ariaLabel={t('navigations.editorModeAria')}
              width="fit"
              selectedKey={editor.editorMode}
              onSelectionChange={(key) => editor.setEditorMode(key as NavigationEditorMode)}
              items={[
                { id: 'tree', label: t('navigations.editorModeTree') },
                { id: 'json', label: t('navigations.editorModeJson') },
              ]}
            />

            <div className="ms-auto flex shrink-0 items-center gap-2">
              <ToolbarActionGroup actions={[...treeActions, ...toolbarActions]} ariaLabel={t('actions.moreActions')} />
            </div>

            {footerActions ? (
              <div className="ms-auto flex shrink-0 items-center gap-2">
                {footerActions}
              </div>
            ) : null}
          </div>

          {editor.jsonError && editor.editorMode === 'json' ? (
            <p role="alert" className="shrink-0 whitespace-pre-wrap text-xs font-semibold text-rose-600">
              <bdi>{editor.jsonError}</bdi>
            </p>
          ) : null}

          {editor.editorMode === 'json' ? (
            <NavigationManifestJsonEditor
              value={editor.jsonText}
              readOnly={editor.isEditorReadOnly}
              onChange={editor.handleJsonTextChange}
            />
          ) : (
            <div className={`flex min-h-0 flex-1 flex-col overflow-y-auto rounded-md border md:flex-row md:overflow-hidden ${BORDER_DEFAULT_CLASS} ${SURFACE_BG_CLASS}`}>
              <NavigationTreeEditor
                page={editor}
                manifest={editor.workingManifest}
              />

              {selectedRow ? (
                <aside className={NAVIGATION_EDITOR_SIDE_PANEL_CLASS}>
                  <p className={PANEL_SECTION_LABEL_CLASS}>
                    {selectedRow.nodeKind === 'group'
                      ? t('navigations.nodeGroup')
                      : selectedRow.nodeKind === 'separator'
                        ? t('navigations.nodeSeparator')
                        : t('navigations.nodeItem')}
                  </p>

                  {selectedRow.nodeKind === 'group' ? (
                    <>
                      <FormField label={t('navigations.groupHeading')}>
                        <UiInput
                          size="sm"
                          ariaLabel={t('navigations.groupHeading')}
                          value={
                            editor.workingManifest.groups[selectedRow.groupIndex]?.heading ?? ''
                          }
                          onChange={(event) => {
                            editor.editorActions.updateGroupHeading(
                              selectedRow.groupIndex,
                              event.target.value.trim() || null,
                            );
                          }}
                        />
                      </FormField>

                      <FormField label={t('navigations.collapsedLabel')}>
                        <UiInput
                          size="sm"
                          value={
                            editor.workingManifest.groups[selectedRow.groupIndex]?.collapsedLabel ?? ''
                          }
                          placeholder={t('navigations.collapsedLabelPlaceholder')}
                          ariaLabel={t('navigations.collapsedLabel')}
                          onChange={(event) => {
                            editor.editorActions.updateGroupCollapsedLabel(
                              selectedRow.groupIndex,
                              event.target.value.trim() || null,
                            );
                          }}
                        />
                      </FormField>

                      <AppButton
                        intent="destructive-soft"
                        size="sm"
                        className="self-start"
                        onClick={() => editor.editorActions.removeGroup(selectedRow.groupIndex)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t('navigations.removeGroup')}
                      </AppButton>
                    </>
                  ) : null}

                  {selectedRow.nodeKind === 'item'
                  && selectedItem
                  && selectedItem.type !== 'separator' ? (
                    <NavigationItemEditorPanel
                      page={editor}
                      groupIndex={selectedRow.groupIndex}
                      itemPath={selectedRow.itemPath}
                      item={selectedItem}
                    />
                  ) : null}

                  {selectedRow.nodeKind === 'separator' ? (
                    <p className={`ps-[4px] text-xs ${TEXT_MUTED_CLASS}`}>
                      {t('navigations.separatorDescription')}
                    </p>
                  ) : null}
                </aside>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const NavigationManifestEditorFooterActions: React.FC<{
  editor: NavigationManifestEditorModel;
  onCancel?: () => void;
  /** Default: Cancel. */
  cancelLabel?: string;
  hideReset?: boolean;
  onSaveClose?: () => void;
  onSave?: () => Promise<void>;
  canSave?: boolean;
  isSaving?: boolean;
}> = ({
  editor,
  onCancel,
  cancelLabel,
  hideReset = false,
  onSaveClose,
  onSave,
  canSave,
  isSaving,
}) => {
  const t = useOptionalCultureT();
  const effectiveCanSave = canSave ?? editor.canSaveEditor;
  const effectiveIsSaving = isSaving ?? editor.isSaving;

  const handleSave = async () => {
    if (onSave) {
      await onSave();
      return;
    }
    await editor.saveEditor();
  };

  const handleSaveClose = async () => {
    if (effectiveCanSave) {
      try {
        await handleSave();
      } catch {
        return;
      }
    }
    onSaveClose?.();
  };

  return (
    <>
      {onCancel ? (
        <AppButton intent="cancel" size="sm" disabled={effectiveIsSaving} onClick={onCancel}>
          <X className="h-3.5 w-3.5" />
          {cancelLabel ?? t('actions.cancel')}
        </AppButton>
      ) : null}
      {!editor.isEditorReadOnly ? (
        <>
          {!hideReset ? (
            <AppButton
              intent="utility"
              size="sm"
              onClick={editor.editorActions.resetDraft}
              disabled={!editor.isEditorDirty}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('navigations.reset')}
            </AppButton>
          ) : null}
          {onSaveClose ? (
            <>
              <AppButton
                intent="secondary"
                size="sm"
                onClick={() => { void handleSave(); }}
                disabled={!effectiveCanSave}
              >
                {effectiveIsSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {t('actions.save')}
              </AppButton>
              <AppButton
                intent="primary"
                size="sm"
                onClick={() => { void handleSaveClose(); }}
                disabled={effectiveIsSaving}
              >
                {effectiveIsSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {t('navigations.saveAndClose')}
              </AppButton>
            </>
          ) : (
            <AppButton
              intent="primary"
              size="sm"
              onClick={() => { void handleSave(); }}
              disabled={!effectiveCanSave}
            >
              {effectiveIsSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              {t('actions.save')}
            </AppButton>
          )}
        </>
      ) : null}
    </>
  );
};
