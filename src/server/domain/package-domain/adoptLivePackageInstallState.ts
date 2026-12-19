import {
  appendStateHistory,
  readInstallStateV1,
  writeInstallState,
} from './installStateRepository';
import type { InstallHistoryEntry, InstallStateV1 } from './types';

type AdoptLivePackageInstallStateInput = {
  packageId: string;
  version: string;
  requestedBy: string;
  pluginKind?: 'extension' | 'vertical-app';
  deploymentStatus?: 'none' | 'pending' | 'applied';
  targetDataSource?: string;
  optionalRecordsInstalled?: boolean;
};

/**
 * Marks a package as installed in Package Manager without running the install lifecycle.
 * Use when dev/phase work already applied schema, nav, and workspace — only catalog + flags need to catch up.
 */
export function adoptLivePackageInstallState(input: AdoptLivePackageInstallStateInput): InstallStateV1 {
  const now = new Date().toISOString();
  const existing = readInstallStateV1(input.packageId);
  const historyEntry: InstallHistoryEntry = {
    operation: 'install',
    version: input.version,
    requestedBy: input.requestedBy,
    at: now,
    result: 'success',
    error: null,
  };

  const state: InstallStateV1 = {
    schema: 'package-install-state',
    schemaVersion: '1.0.0',
    packageId: input.packageId,
    status: 'installed',
    activeVersion: input.version,
    updatedAt: now,
    enabled: true,
    targetDataSource: input.targetDataSource ?? existing?.targetDataSource ?? 'default',
    pluginKind: input.pluginKind ?? existing?.pluginKind ?? 'extension',
    deploymentStatus: input.deploymentStatus ?? existing?.deploymentStatus ?? 'applied',
    optionalRecordsInstalled: input.optionalRecordsInstalled ?? existing?.optionalRecordsInstalled ?? true,
    ...(existing?.history ? { history: existing.history } : {}),
  };

  const withHistory = appendStateHistory(state, historyEntry);
  writeInstallState(withHistory);
  return withHistory;
}