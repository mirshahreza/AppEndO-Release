import React from 'react';
import { PortalsWorkspace } from '../../features/platform-portals/PortalsWorkspace';
import { PortalNavigationsModal } from './PortalNavigationsModal';

/**
 * Portals page with the navigations editor. The editor composes the
 * platform-navigations feature, so it is wired here rather than inside
 * features/platform-portals.
 */
export const PlatformPortalsPage: React.FC = () => (
  <PortalsWorkspace renderNavigationsModal={(props) => <PortalNavigationsModal {...props} />} />
);
