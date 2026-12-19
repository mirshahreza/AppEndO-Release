import React, { Suspense } from 'react';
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

const ExperienceMountRuntimeProvidersBundle = React.lazy(() =>
  loadExperienceMountRuntimeProvidersBundle().then((module) => ({
    default: module.ExperienceMountRuntimeProvidersBundle,
  })),
);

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
    <Suspense fallback={props.children}>
      <ExperienceMountRuntimeProvidersBundle {...props} />
    </Suspense>
  );
}
