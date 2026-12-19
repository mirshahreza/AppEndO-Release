import React from 'react';
import { PageCommentsHubPageView } from './components/PageCommentsHubPageView';
import { usePageCommentsHubPage } from './hooks/usePageCommentsHubPage';

export const PageCommentsHubPage: React.FC = () => {
  const page = usePageCommentsHubPage();
  return <PageCommentsHubPageView page={page} />;
};