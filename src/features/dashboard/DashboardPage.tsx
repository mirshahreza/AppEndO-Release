import React from 'react';
import { useLocation } from 'react-router-dom';
import { isDashboardHomePathname } from '../../shared/lib/dashboardHomePath';
import { DashboardWorkspace } from './components/DashboardWorkspace';

export const Dashboard: React.FC = () => {
  const { pathname } = useLocation();
  if (!isDashboardHomePathname(pathname)) {
    return null;
  }
  return <DashboardWorkspace />;
};
