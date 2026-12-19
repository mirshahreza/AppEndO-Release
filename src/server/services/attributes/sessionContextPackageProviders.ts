import type { MergedContextEntry } from './sessionContextTypes';
import { buildPackageSessionContextEntries } from '../package-runtime/packageSessionContext.service';
// appendo-package:private-vertical:start
import { buildVerticalSessionContextPackageEntries } from '../../verticals/serverVerticalImportBridge';
// appendo-package:private-vertical:end

export type SessionContextPackageProvider = {
  packageId: string;
  build: (input: { userId: number; roles: string[] }) => Promise<Record<string, MergedContextEntry>>;
};

const PACKAGE_PROVIDERS: SessionContextPackageProvider[] = [
  // appendo-package:private-vertical:start
  {
    packageId: 'private-vertical',
    build: buildVerticalSessionContextPackageEntries,
  },
  // appendo-package:private-vertical:end
];

/**
 * Package entries for one user's session context: keys installed packages declare in
 * `capabilities.session_context` (namespaced `user.pkg.*` / `app.pkg.*`), then the build-time stitch.
 */
export const runSessionContextPackageProviders = async (input: {
  userId: number;
  roles: string[];
}): Promise<Record<string, MergedContextEntry>> => {
  const merged: Record<string, MergedContextEntry> = {};
  try {
    Object.assign(merged, await buildPackageSessionContextEntries(input));
  } catch (error) {
    console.warn('[session] installed package session context failed', error);
  }
  for (const provider of PACKAGE_PROVIDERS) {
    try {
      const entries = await provider.build(input);
      Object.assign(merged, entries);
    } catch (error) {
      console.warn(`[session] package context provider failed (${provider.packageId})`, error);
    }
  }
  return merged;
};