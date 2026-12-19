import type { MergedContextEntry } from './sessionContextTypes';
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

export const runSessionContextPackageProviders = async (input: {
  userId: number;
  roles: string[];
}): Promise<Record<string, MergedContextEntry>> => {
  const merged: Record<string, MergedContextEntry> = {};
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