import React from 'react';
import { useDataSourcesPage } from '../hooks/useDataSourcesPage';
import { DataSourcesPageView } from './DataSourcesPageView';

export const DataSourcesWorkspace: React.FC = () => {
  const page = useDataSourcesPage();
  return <DataSourcesPageView page={page} />;
};
