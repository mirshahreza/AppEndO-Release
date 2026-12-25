import React from 'react';
import { AppRouteLoading } from '../../components/AppRouteLoading';
import { LazyBoundary, lazyComponent } from '../../components/lazyComponent';
import type { ExperienceMountRuntimeProvidersBundleProps } from './ExperienceMountRuntimeProvidersBundle';
import { loadMountRuntimeHost } from './clientVerticalExtension';

/** Bundle chunk plus the registered vertical mount host, so the host never mounts after the routes. */
const loadExperienceMountRuntimeProvidersBundle = async () => {
  const [bundle] = await Promise.all([
    import('./ExperienceMountRuntimeProvidersBundle'),
    loadMountRuntimeHost(),
  ]);
  return bundle;
};

const ExperienceMountRuntimeProvidersBundle = lazyComponent(() => (
  loadExperienceMountRuntimeProvidersBundle().then((module) => module.ExperienceMountRuntimeProvidersBundle)
));

let experienceMountRuntimeProvidersPreload: Promise<unknown> | null = null;

export function preloadExperienceMountRuntimeProviders(): Promise<unknown> {
  if (!experienceMountRuntimeProvidersPreload) {
    experienceMountRuntimeProvidersPreload = loadExperienceMountRuntimeProvidersBundle();
  }
  return experienceMountRuntimeProvidersPreload;
}

export function LazyExperienceMountRuntimeProviders(
  props: ExperienceMountRuntimeProvidersBundleProps,
): React.ReactElement {
  return (
    <LazyBoundary fallback={<AppRouteLoading />}>
      <ExperienceMountRuntimeProvidersBundle {...props} />
    </LazyBoundary>
  );
}
