/**
 * Contract a package UI module uses at runtime.
 * The host installs one copy of React, HeroUI, and the UI facade on
 * `globalThis.__APPENDO_PACKAGE_RUNTIME__`. Package bundles read that object
 * and do not ship a second copy.
 */

export const PACKAGE_UI_PREBUILT_BANNER = '/* appendo-package-ui-prebuilt:v1 */';

/** Key the host uses when it installs the `@appendo/ui` facade. */
export const APPENDO_UI_RUNTIME_KEY = '@appendo/ui';

export type PackageRuntimeModuleMap = Record<string, Record<string, unknown>>;

export type PackageRuntime = {
  React?: object;
  ReactJSXRuntime?: {
    jsx?: unknown;
    jsxs?: unknown;
    jsxDEV?: unknown;
    Fragment?: unknown;
  };
  ReactDOM?: object;
  HeroUIReact?: object;
  ReactQuery?: object;
  LucideReact?: object;
  AppInternalModules?: PackageRuntimeModuleMap;
};

type RuntimeHost = typeof globalThis & {
  __APPENDO_PACKAGE_RUNTIME__?: PackageRuntime;
};

export function getPackageRuntime(): PackageRuntime {
  const runtime = (globalThis as RuntimeHost).__APPENDO_PACKAGE_RUNTIME__;
  if (!runtime?.React) {
    throw new Error('Package UI runtime is not initialized. Reload the app and try again.');
  }
  return runtime;
}
