import React, { useMemo } from "react";

import { ChevronDown, ChevronUp, FolderPlus, Loader2, Navigation, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";

import { formatQueryError } from "../../../shared/api/client";

import {
  AppButton,
  AppTableGrid,
  CreateEditModalShell,
  FormField,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  QueryErrorPanel,
  ToolbarActionGroupWithRefresh,
  ToolbarBuiltInFilter,
  UiInput,
  UiSegmentedControl,
  ListPageToolbarFrame,
  ListPageShell,
} from '../../../shared/ui';

import { cn } from "../../../lib/utils";
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';

import { useCultureT } from "../../../core/culture/CultureContext";

import {
  NAVIGATION_EDITOR_ID_CLASS,
  NAVIGATION_EDITOR_SIDE_PANEL_CLASS,
} from "../../../shared/platform-navigations/navigationConstants";

import { getNavigationItemAtPath } from "../lib/navigationTreeRows";

import type {
  PlatformNavigationsPageModel,
} from "../hooks/usePlatformNavigationsPage";

import { NavigationDeleteModal } from "../../../shared/platform-navigations/NavigationDeleteModal";

import { NavigationItemEditorPanel } from "./NavigationItemEditorPanel";
import { APP_LIST_PREFERENCE_KEYS } from "../../../shared/lib/listPreferenceKeys";

import { NavigationManifestJsonEditor } from "./NavigationManifestJsonEditor";

import { NavigationTreeEditor } from "./NavigationTreeEditor";
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
} from "../../../shared/ui/neutralTones";

const NAVIGATION_FILE_PATH = "platform-registry/navigation/{id}.json";

type NavigationsPageViewProps = {
  page: PlatformNavigationsPageModel;
};

const PANEL_SECTION_LABEL_CLASS = cn("ps-[4px] text-xs font-semibold", TEXT_MUTED_CLASS);

export const NavigationsPageView: React.FC<NavigationsPageViewProps> = ({
  page,
}) => {
  const t = useCultureT();

  const editorModeOptions = useMemo(
    () => [
      { value: "tree" as const, label: t("navigations.editorModeTree") },
      { value: "json" as const, label: t("navigations.editorModeJson") },
    ],
    [t],
  );

  const [idHelperBefore, ...idHelperRest] = t("navigations.idHelper").split("{path}");

  const closeCreateModal = () => {
    page.setCreateModalOpen(false);
    page.setFormError(null);
  };

  const loadError = page.listQuery.isError ? page.listQuery.error : null;

  const selectedRow = page.selection;

  const selectedItem =
    selectedRow?.nodeKind === "item" && page.workingManifest
      ? getNavigationItemAtPath(
          page.workingManifest.groups[selectedRow.groupIndex]!,

          selectedRow.itemPath,
        )
      : null;

  return (
    <ListPageShell onGridScroll={page.onGridScroll}>
      <ListPageToolbarFrame>

        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <ToolbarBuiltInFilter
            value={page.builtInFilter}
            onChange={page.setBuiltInFilter}
          />
        </div>

        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <ToolbarActionGroupWithRefresh
            onRefresh={() => { void page.listQuery.refetch(); }}
            isRefreshing={page.listQuery.isFetching && !page.listQuery.isLoading}
            actions={[
              {
                id: "add-navigation",
                label: t("navigations.addNavigation"),
                icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: "create",
                priority: 'always',
                onClick: () => {
                  page.setFormError(null);
                  page.setCreateModalOpen(true);
                },
              },
            ]}
          />
        </div>
      </ListPageToolbarFrame>

      {page.formError && !page.editorId && !page.deleteTargetId && !page.createModalOpen ? (
        <div className="mx-5 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {page.formError}
        </div>
      ) : null}

      <AppTableGrid
        persistListKey={APP_LIST_PREFERENCE_KEYS.platformNavigations}
        columns={page.gridColumns}
        getCardRowActions={page.getCardRowActions}
        rows={page.displayItems}
        getRowKey={(row) => row.id}
        presentation="cards"
        compact={{ tablet: { cardsPerRow: 2 } }}
        isLoading={page.listQuery.isLoading}
        loadingMessage={t("navigations.loading")}
        errorContent={
          loadError ? (
            <QueryErrorPanel
              message={t("navigations.loadFailed")}
              detail={formatQueryError(
                loadError,
                t("navigations.loadFailedDetail"),
              )}
              onRetry={() => {
                void page.retryLoad();
              }}
            />
          ) : undefined
        }
        isEmpty={!page.listQuery.isLoading && page.displayItems.length === 0}
        emptyMessage={t("navigations.empty")}
      />

      {page.createModalOpen ? (
        <CreateEditModalShell
          size="md"
          ariaLabel={t("navigations.addManifest")}
          title={
            <span className="flex items-center gap-2">
              <Navigation className="h-4 w-4 shrink-0 text-indigo-600" />
              {t("navigations.addManifest")}
            </span>
          }
          onClose={page.isSaving ? () => undefined : closeCreateModal}
          footer={
            <>
              <AppButton
                intent="cancel"
                size="sm"
                disabled={page.isSaving}
                onClick={closeCreateModal}
              >
                <X className="h-3.5 w-3.5" />
                {t("actions.cancel")}
              </AppButton>

              <AppButton
                intent="primary"
                size="sm"
                disabled={page.isSaving}
                onClick={() => {
                  // The hook already shows the failure in the dialog.
                  void page.createManifest().catch(() => undefined);
                }}
              >
                {page.isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {page.isSaving ? t("navigations.creating") : t("actions.create")}
              </AppButton>
            </>
          }
        >
          <FormField label={t("navigations.idLabel")} required>
            <UiInput
              size="sm"
              dir={page.createIdInput ? 'ltr' : undefined}
              value={page.createIdInput}
              placeholder={t("navigations.idPlaceholder")}
              ariaLabel={t("navigations.idLabel")}
              onChange={(event) => page.setCreateIdInput(event.target.value)}
            />
          </FormField>
          <p className={cn("mt-1 text-xs", TEXT_MUTED_CLASS)}>
            {idHelperBefore}
            {idHelperRest.length > 0 ? <bdi dir="ltr" className="font-mono">{NAVIGATION_FILE_PATH}</bdi> : null}
            {idHelperRest}
          </p>
          {page.formError ? (
            <p role="alert" className="mt-2 text-xs font-semibold text-rose-600">
              <bdi>{page.formError}</bdi>
            </p>
          ) : null}
        </CreateEditModalShell>
      ) : null}

      <NavigationDeleteModal
        targetId={page.deleteTargetId}
        deleteError={page.deleteTargetId ? page.formError : null}
        isDeleting={page.isSaving}
        onCancel={() => {
          page.setDeleteTargetId(null);

          page.setFormError(null);
        }}
        onConfirm={() => {
          // The hook already shows the failure in the dialog.
          void page.removeManifest(page.deleteTargetId!).catch(() => undefined);
        }}
      />

      {page.editorId ? (
        <CreateEditModalShell
          size="maximized"
          shellClassName={page.detailQuery.isError && !page.workingManifest ? CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS : undefined}
          bodyOuterClassName="flex min-h-0 flex-1 flex-col"
          bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
          ariaLabel={t("navigations.editManifest")}
          title={
            <span className="flex items-center gap-2">
              <Navigation className="h-4 w-4 shrink-0 text-indigo-600" />
              {t("navigations.editManifest")}
            </span>
          }
          onClose={page.isSaving ? () => undefined : page.closeEditor}
          footer={
            <>
              {!page.isEditorReadOnly ? (
                <AppButton
                  intent="utility"
                  size="sm"
                  className="me-auto"
                  onClick={page.editorActions.resetDraft}
                  disabled={!page.isEditorDirty || page.isSaving}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t("navigations.reset")}
                </AppButton>
              ) : null}

              <AppButton intent="cancel" size="sm" disabled={page.isSaving} onClick={page.closeEditor}>
                <X className="h-3.5 w-3.5" />
                {t("actions.cancel")}
              </AppButton>

              {!page.isEditorReadOnly ? (
                  <AppButton
                    intent="primary"
                    size="sm"
                    onClick={() => {
                      // The hook already shows the failure in the dialog.
                      void page.saveEditor().catch(() => undefined);
                    }}
                    disabled={!page.canSaveEditor}
                  >
                    {page.isSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {page.isSaving ? t("actions.saving") : t("actions.save")}
                  </AppButton>
              ) : null}
            </>
          }
        >
          <div className="flex min-h-0 flex-1 flex-col gap-4">
            {page.formError ? (
              <p role="alert" className="text-xs font-semibold text-rose-600">
                <bdi>{page.formError}</bdi>
              </p>
            ) : null}

            {page.isEditorBuiltIn ? (
              <p className="text-xs text-amber-700">{t("navigations.builtinReadOnlyBanner")}</p>
            ) : null}

            {page.detailQuery.isError && !page.workingManifest ? (
              <QueryErrorPanel
                message={t("navigations.editorLoadFailed")}
                onRetry={() => { void page.detailQuery.refetch(); }}
                isRetrying={page.detailQuery.isFetching}
              />
            ) : page.detailQuery.isLoading || !page.workingManifest ? (
              <div className={cn('flex flex-1 items-center justify-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("navigations.loadingTree")}
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <div className={NAVIGATION_EDITOR_ID_CLASS}>
                    <bdi>{page.workingManifest.id}</bdi>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <AppButton
                      intent="create"
                      size="sm"
                      disabled={page.editorMode !== "tree"}
                      onClick={page.editorActions.addGroup}
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      {t("navigations.addGroup")}
                    </AppButton>

                    <AppButton
                      intent="create"
                      size="sm"
                      disabled={page.editorMode !== "tree"}
                      onClick={page.editorActions.addItemAtSelection}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t("navigations.addItem")}
                    </AppButton>

                    <AppButton
                      intent="utility"
                      size="sm"
                      disabled={page.editorMode !== "tree" || !page.canMoveTreeNodeStep("up")}
                      onClick={() => page.moveTreeNodeStep("up")}
                      aria-label={t("navigations.moveNodeUpAria")}
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </AppButton>

                    <AppButton
                      intent="utility"
                      size="sm"
                      disabled={page.editorMode !== "tree" || !page.canMoveTreeNodeStep("down")}
                      onClick={() => page.moveTreeNodeStep("down")}
                      aria-label={t("navigations.moveNodeDownAria")}
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </AppButton>
                  </div>

                  <span className={cn('mx-2 h-4 shrink-0 border-s', BORDER_DEFAULT_CLASS)} aria-hidden="true" />

                  <UiSegmentedControl
                    ariaLabel={t("navigations.editorModeAria")}
                    width="fit"
                    selectedKey={page.editorMode}
                    onSelectionChange={(key) => page.setEditorMode(key as "tree" | "json")}
                    items={editorModeOptions.map((option) => ({ id: option.value, label: option.label }))}
                  />
                </div>

                {page.jsonError && page.editorMode === "json" ? (
                  <p role="alert" className="shrink-0 whitespace-pre-wrap text-xs font-semibold text-rose-600">
                    <bdi>{page.jsonError}</bdi>
                  </p>
                ) : null}

                {page.editorMode === "json" ? (
                  <NavigationManifestJsonEditor
                    value={page.jsonText}
                    readOnly={page.isEditorReadOnly}
                    onChange={page.handleJsonTextChange}
                  />
                ) : (
                <div className={cn('flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border md:flex-row', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
                  <NavigationTreeEditor
                    page={page}
                    manifest={page.workingManifest}
                  />

                  {selectedRow ? (
                    <aside className={NAVIGATION_EDITOR_SIDE_PANEL_CLASS}>
                      <p className={PANEL_SECTION_LABEL_CLASS}>
                        {selectedRow.nodeKind === "group"
                          ? t("navigations.nodeGroup")
                          : selectedRow.nodeKind === "separator"
                            ? t("navigations.nodeSeparator")
                            : t("navigations.nodeItem")}
                      </p>

                      {selectedRow.nodeKind === "group" ? (
                        <>
                          <FormField label={t("navigations.groupHeading")}>

                            <UiInput
                              size="sm"
                              value={
                                page.workingManifest.groups[selectedRow.groupIndex]
                                  ?.heading ?? ""
                              }
                              onChange={(event) => {
                                page.editorActions.updateGroupHeading(
                                  selectedRow.groupIndex,
                                  event.target.value.trim() || null,
                                );
                              }}
                            />
                          </FormField>

                          <FormField label={t("navigations.collapsedLabel")}>

                            <UiInput
                              size="sm"
                              value={
                                page.workingManifest.groups[selectedRow.groupIndex]
                                  ?.collapsedLabel ?? ""
                              }
                              placeholder={t("navigations.collapsedLabelPlaceholder")}
                              ariaLabel={t("navigations.collapsedLabel")}
                              onChange={(event) => {
                                page.editorActions.updateGroupCollapsedLabel(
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
                            onClick={() =>
                              page.editorActions.removeGroup(
                                selectedRow.groupIndex,
                              )
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {t("navigations.removeGroup")}
                          </AppButton>
                        </>
                      ) : null}

                      {selectedRow.nodeKind === "item" &&
                      selectedItem &&
                      selectedItem.type !== "separator" ? (
                        <NavigationItemEditorPanel
                          page={page}
                          groupIndex={selectedRow.groupIndex}
                          itemPath={selectedRow.itemPath}
                          item={selectedItem}
                        />
                      ) : null}

                      {selectedRow.nodeKind === "separator" ? (
                        <p className={cn('ps-[4px] text-xs', TEXT_MUTED_CLASS)}>
                          {t("navigations.separatorDescription")}
                        </p>
                      ) : null}
                    </aside>
                  ) : null}
                </div>
                )}
              </div>
            )}
          </div>
        </CreateEditModalShell>
      ) : null}
    </ListPageShell>
  );
};
