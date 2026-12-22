import React from 'react';
import type { DataSourcesPageModel } from '../hooks/useDataSourcesPage';
import { DataSourceDeleteModal } from './DataSourceDeleteModal';
import { DataSourceFormModal } from './DataSourceFormModal';
import { DataSourceCardGrid } from './DataSourceCardGrid';
import { DataSourcesFeedbackToasts } from './DataSourcesFeedbackToasts';
import { DataSourcesToolbar } from './DataSourcesToolbar';

type DataSourcesPageViewProps = {
  page: DataSourcesPageModel;
};

export const DataSourcesPageView: React.FC<DataSourcesPageViewProps> = ({ page }) => {
  return (
    <div className="flex h-full w-full flex-col bg-white" id="data-sources-container">
      <DataSourcesToolbar page={page} />
      <DataSourceCardGrid
        isLoading={page.loading}
        isError={page.isError}
        error={page.listLoadError}
        onRetry={() => void page.refreshList()}
        isRetrying={page.isRetryingList}
        items={page.items}
        testingId={page.testingId}
        onTest={(id) => { void page.testConnectivity(id); }}
        onEdit={page.openEditDialog}
        onDelete={page.openDeleteConfirm}
      />
      <DataSourceFormModal page={page} />
      {page.deleteTarget && (
        <DataSourceDeleteModal
          target={page.deleteTarget}
          isDeleting={page.isDeleting}
          error={page.deleteError}
          onCancel={page.cancelDelete}
          onConfirm={() => void page.confirmDelete()}
        />
      )}
      <DataSourcesFeedbackToasts
        error={page.error}
        successMessage={page.successMessage}
        onDismissError={page.dismissError}
        onDismissSuccess={page.dismissSuccess}
      />
    </div>
  );
};
