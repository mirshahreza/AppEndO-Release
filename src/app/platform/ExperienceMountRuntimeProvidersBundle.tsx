import React from 'react';
import { FeedbackWindowChromeHostProviders } from '../../features/feedback/components/FeedbackWindowChromeHostProviders';
import { InlineTranslationProvider } from '../../features/access-assistant/inlineTranslation/InlineTranslationProvider';
import { getLoadedMountRuntimeHost } from './clientVerticalExtension';

export type ExperienceMountRuntimeProvidersBundleProps = {
  children: React.ReactNode;
  includeVerticalMountHost: boolean;
};

/**
 * Studio mount runtime hosts (inline translation, optional vertical mount host) in a dedicated chunk.
 */
export function ExperienceMountRuntimeProvidersBundle({
  children,
  includeVerticalMountHost,
}: ExperienceMountRuntimeProvidersBundleProps): React.ReactElement {
  const VerticalMountHost = includeVerticalMountHost ? getLoadedMountRuntimeHost() : null;
  const inner = VerticalMountHost ? (
    <VerticalMountHost>
      {children}
    </VerticalMountHost>
  ) : (
    children
  );

  return (
    <FeedbackWindowChromeHostProviders>
      <InlineTranslationProvider>
        {inner}
      </InlineTranslationProvider>
    </FeedbackWindowChromeHostProviders>
  );
}
