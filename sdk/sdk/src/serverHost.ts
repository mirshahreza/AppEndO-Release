/**
 * Versioned host a package server module receives when the platform loads it
 * as a real Node module (not inside the package API vm sandbox).
 *
 * Version 1 exposes `require(specifier)`, which returns the platform's live
 * module instance so Sequelize, Prisma, Express, and module caches are shared.
 */
export const PACKAGE_SERVER_HOST_INTERFACE_VERSION = 1;

export type AppendoPackageServerHost = {
  interfaceVersion: typeof PACKAGE_SERVER_HOST_INTERFACE_VERSION;
  require: (specifier: string) => Record<string, unknown>;
};

export const PACKAGE_SERVER_HOST_GLOBAL = '__APPENDO_PACKAGE_HOST__';

type HostGlobal = typeof globalThis & {
  __APPENDO_PACKAGE_HOST__?: AppendoPackageServerHost;
};

export function readPackageServerHost(): AppendoPackageServerHost {
  const host = (globalThis as HostGlobal).__APPENDO_PACKAGE_HOST__;
  if (!host || host.interfaceVersion !== PACKAGE_SERVER_HOST_INTERFACE_VERSION) {
    throw new Error(
      `Package server host interface ${PACKAGE_SERVER_HOST_INTERFACE_VERSION} is not installed.`,
    );
  }
  return host;
}
