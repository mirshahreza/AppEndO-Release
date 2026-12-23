import React from 'react';
import type { ServerFunctionsPageState } from '../hooks/useServerFunctionsPage';
import { FunctionListSidebar } from './FunctionListSidebar';

type ServerFunctionSidebarPanelProps = {
  page: ServerFunctionsPageState;
  layout?: 'page' | 'sidebar';
  onOpenUnusedFunctions?: () => void;
  onOpenDevReference?: () => void;
};

export const ServerFunctionSidebarPanel: React.FC<ServerFunctionSidebarPanelProps> = ({
  page,
  layout = 'page',
  onOpenUnusedFunctions,
  onOpenDevReference,
}) => (
  <FunctionListSidebar
    layout={layout}
    isLargeScreen={page.isLargeScreen}
    sidebarWidth={page.sidebarWidth}
    activeId={page.activeId}
    onLoadFunction={page.loadFunctionFromList}
    builtInFilter={page.builtInFilter}
    onBuiltInFilterChange={page.setBuiltInFilter}
    searchQuery={page.searchQuery}
    setSearchQuery={page.setSearchQuery}
    methodFilter={page.methodFilter}
    setMethodFilter={page.setMethodFilter}
    groups={page.groups}
    isCatalogLoading={page.isCatalogLoading}
    isCatalogFetching={page.isCatalogFetching}
    catalogError={page.catalogQuery.isError && !page.catalogQuery.data
      ? (page.catalogQuery.error instanceof Error ? page.catalogQuery.error.message : String(page.catalogQuery.error))
      : null}
    onRefreshCatalog={page.refreshCatalog}
    onCreateScript={page.openCreateDialog}
    onDuplicateFunction={page.openDuplicateDialog}
    onRenameFunction={page.openRenameDialog}
    onConfigureAccess={page.openAccessDialog}
    onConfigureSettings={page.openSettingsDialog}
    onDeleteFunction={page.handleDeleteFunction}
    onOpenUnusedFunctions={onOpenUnusedFunctions}
    onOpenDevReference={onOpenDevReference}
    isFunctionActionBusy={page.isDuplicating || page.isRenaming || page.isSavingAccess || page.isSavingSettings}
  />
);
