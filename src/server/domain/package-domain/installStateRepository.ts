import fs from 'fs';
import { atomicWriteText, packageDirs, readInstallState } from '../../../core/packages/PackageFileStore';
import { installStatePath } from './storage';
import type { InstallHistoryEntry, InstallStateV1 } from './types';
import { MAX_HISTORY_ITEMS } from './types';
import { bumpPackageApiRouteCache } from './packageApiRouteCacheStamp';

type InstallSummary = Pick<InstallStateV1, 'status' | 'activeVersion' | 'enabled' | 'retainedArtifacts'>;

/** Summaries by file path; one holds as long as the file's identity (a write replaces the file) does. */
const summaries = new Map<string, { fileKey: string; summary: InstallSummary | null }>();

/** The fields the version maps below need. Requests ask for them every 2 seconds, so an unchanged file is not read again. */
function readInstallSummary(packageId: string): InstallSummary | null {
  const file = installStatePath(packageId);
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat) {
    summaries.delete(file);
    return null;
  }
  const fileKey = `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  const known = summaries.get(file);
  if (known?.fileKey === fileKey) return known.summary;
  const state = readInstallStateV1(packageId);
  const summary = state && {
    status: state.status,
    activeVersion: state.activeVersion,
    enabled: state.enabled,
    retainedArtifacts: state.retainedArtifacts,
  };
  summaries.set(file, { fileKey, summary });
  return summary;
}

export function readInstallStateV1(packageId: string): InstallStateV1 | null {
  const state = readInstallState(packageId);
  if (!state) return null;
  return state as InstallStateV1;
}

export function writeInstallState(state: InstallStateV1): void {
  fs.mkdirSync(packageDirs.installed, { recursive: true });
  atomicWriteText(installStatePath(state.packageId), JSON.stringify(state, null, 2));
  summaries.delete(installStatePath(state.packageId));
  bumpPackageApiRouteCache();
}

export function appendStateHistory(
  state: InstallStateV1,
  entry: InstallHistoryEntry,
): InstallStateV1 {
  const history = [entry, ...(state.history ?? [])].slice(0, MAX_HISTORY_ITEMS);
  return { ...state, history };
}

function getInstalledPluginIds(): string[] {
  if (!fs.existsSync(packageDirs.installed)) return [];
  return fs
    .readdirSync(packageDirs.installed)
    .filter((f) => f.endsWith('.install-state.json'))
    .map((f) => f.replace('.install-state.json', ''));
}

export function getInstalledVersionsMap(): Map<string, string> {
  const out = new Map<string, string>();
  for (const packageId of getInstalledPluginIds()) {
    const st = readInstallSummary(packageId);
    if (st?.status === 'installed' && st.activeVersion) {
      out.set(packageId, st.activeVersion);
    }
  }
  return out;
}

export function isPluginRuntimeEnabled(packageId: string): boolean {
  const state = readInstallSummary(packageId);
  if (!state || state.status !== 'installed' || !state.activeVersion) {
    return false;
  }
  return state.enabled !== false;
}

export function getEnabledInstalledVersionsMap(): Map<string, string> {
  const out = new Map<string, string>();
  for (const packageId of getInstalledPluginIds()) {
    const st = readInstallSummary(packageId);
    if (st?.status === 'installed' && st.activeVersion && st.enabled !== false) {
      out.set(packageId, st.activeVersion);
    }
  }
  return out;
}

export function getRetainedPackageUiVersionsMap(): Map<string, string> {
  const out = new Map<string, string>();
  for (const packageId of getInstalledPluginIds()) {
    const st = readInstallSummary(packageId);
    if (st?.status !== 'not_installed') continue;
    if (!st.retainedArtifacts?.uiComponents || !st.retainedArtifacts.version) continue;
    out.set(packageId, st.retainedArtifacts.version);
  }
  return out;
}
