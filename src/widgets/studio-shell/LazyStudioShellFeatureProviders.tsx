import React from 'react';
import { AppRouteLoading } from '../../components/AppRouteLoading';
import { LazyBoundary, lazyComponent } from '../../components/lazyComponent';
import type { StudioShellFeatureProvidersBundleProps } from './StudioShellFeatureProvidersBundle';

const StudioShellFeatureProvidersBundle = lazyComponent(() => (
  import('./StudioShellFeatureProvidersBundle').then((module) => module.StudioShellFeatureProvidersBundle)
));

let studioShellFeatureProvidersPreload: Promise<unknown> | null = null;

/** The shell loaders wait for this chunk too (`resolvers.ts`), so the loader below rarely shows. */
export function preloadStudioShellFeatureProviders(): Promise<unknown> {
  if (!studioShellFeatureProvidersPreload) {
    studioShellFeatureProvidersPreload = import('./StudioShellFeatureProvidersBundle');
  }
  return studioShellFeatureProvidersPreload;
}

export function LazyStudioShellFeatureProviders(
  props: StudioShellFeatureProvidersBundleProps,
): React.ReactElement {
  return (
    <LazyBoundary fallback={<AppRouteLoading />}>
      <StudioShellFeatureProvidersBundle {...props} />
    </LazyBoundary>
  );
}