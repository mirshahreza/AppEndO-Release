import React from 'react';
import { FeedbackSurfaceProvider } from '../../shared/context/FeedbackSurfaceContext';
import { StudioToolsHostProviders } from '../../features/access-assistant/components/StudioToolsHostProviders';
import { FeedbackWindowChromeHostProviders } from '../../features/feedback/components/FeedbackWindowChromeHostProviders';
import { PageToolbarFeedbackActions } from '../../features/feedback/components/PageToolbarFeedbackActions';
import { RegisteredPageToolbarFeedbackProvider } from '../../shared/ui/shell/registeredPageToolbarFeedback';

export type StudioShellFeatureProvidersBundleProps = {
  pageKey: string | null | undefined;
  pageTitle: string;
  children: React.ReactNode;
};

/**
 * Eager subtree kept in its own async chunk — not in AdminLayout / AppShell / designer shell chrome.
 */
export function StudioShellFeatureProvidersBundle({
  pageKey,
  pageTitle,
  children,
}: StudioShellFeatureProvidersBundleProps): React.ReactElement {
  return (
    <FeedbackSurfaceProvider defaultPageKey={pageKey}>
      <RegisteredPageToolbarFeedbackProvider component={PageToolbarFeedbackActions}>
        <StudioToolsHostProviders pageKey={pageKey} pageTitle={pageTitle}>
          <FeedbackWindowChromeHostProviders>
            {children}
          </FeedbackWindowChromeHostProviders>
        </StudioToolsHostProviders>
      </RegisteredPageToolbarFeedbackProvider>
    </FeedbackSurfaceProvider>
  );
}