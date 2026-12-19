import { createRequire } from 'node:module';
import path from 'node:path';
import {
  ensureDeveloperLibrariesStore,
  getDeveloperLibrariesRoot,
} from '../libraries/developerLibrariesStore';

function libsRequire() {
  ensureDeveloperLibrariesStore();
  return createRequire(path.join(getDeveloperLibrariesRoot(), 'package.json'));
}

/** Resolve a native/protocol library from packages-storage/libs only. */
export function requireInstalledPackageLibrary<T>(specifier: string): T {
  try {
    return libsRequire()(specifier) as T;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Package library "${specifier}" is not installed. Install the extension package that provides it. ${detail}`,
    );
  }
}

export function resolveInstalledPackageLibraryPath(specifier: string): string {
  try {
    return libsRequire().resolve(specifier);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Package library "${specifier}" is not installed. Install the extension package that provides it. ${detail}`,
    );
  }
}

export function isInstalledPackageLibraryPresent(specifier: string): boolean {
  try {
    libsRequire().resolve(specifier);
    return true;
  } catch {
    return false;
  }
}