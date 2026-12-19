import React, { useEffect } from 'react';
import { PortalsPageView, type PortalNavigationsModalRenderProps } from './components/PortalsPageView';
import { usePortalsPage } from './hooks/usePortalsPage';

type PortalsWorkspaceProps = {
  renderNavigationsModal?: (props: PortalNavigationsModalRenderProps) => React.ReactNode;
};

export const PortalsWorkspace: React.FC<PortalsWorkspaceProps> = ({ renderNavigationsModal }) => {
  const page = usePortalsPage();

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Portals';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  return <PortalsPageView page={page} renderNavigationsModal={renderNavigationsModal} />;
};
