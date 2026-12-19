/**
 * After `npm run ci:local`, SQL Server e2e may leave private-vertical on fake version "ci"
 * without extracted UI runtimes (issue #479). Restores activeVersion when the runtime
 * folder for the current version is missing but a real artifact version has files.
 *
 *   npx tsx scripts/dev/repair-package-versions-after-ci.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { packageDirs, readPackageIndex } from '../../src/core/packages/PackageFileStore';
import { resolveRuntimeEntryPath } from '../../src/server/services/package-runtime/packageUiRuntime.service';
import { readObjectRegistry } from '../../src/server/domain/package-domain/objectRegistryRepository';

type InstallState = {
  packageId: string;
  activeVersion?: string | null;
  status?: string;
};

const installedDir = path.join(packageDirs.root, 'installed');

const listUiEntries = (packageId: string): string[] => {
  const registry = readObjectRegistry(packageId);
  if (!registry) return [];
  const routes = (registry.records.uiRoutes ?? []).map((r) => r.entry.trim());
  const components = registry.records.uiComponents.map((c) => c.entry.trim());
  return [...new Set([...routes, ...components].filter(Boolean))];
};

const runtimeLooksComplete = (packageId: string, version: string, entries: string[]): boolean => {
  if (entries.length === 0) return true;
  return entries.every((entry) => {
    const abs = resolveRuntimeEntryPath(packageId, version, entry);
    return Boolean(abs && fs.existsSync(abs));
  });
};

const pickRepairVersion = (packageId: string, entries: string[]): string | null => {
  const index = readPackageIndex().packages.find((p) => p.packageId === packageId);
  if (!index) return null;
  const candidates = [
    index.latestVersion,
    ...index.versions.map((v) => v.version),
  ].filter((v, i, arr) => v && arr.indexOf(v) === i);
  for (const version of candidates) {
    if (version === 'ci') continue;
    if (runtimeLooksComplete(packageId, version, entries)) return version;
  }
  return null;
};

const main = (): void => {
  if (!fs.existsSync(installedDir)) {
    console.log('[repair] no packages-storage/installed — nothing to do.');
    return;
  }
  let fixed = 0;
  for (const file of fs.readdirSync(installedDir)) {
    if (!file.endsWith('.install-state.json')) continue;
    const filePath = path.join(installedDir, file);
    const state = JSON.parse(fs.readFileSync(filePath, 'utf8')) as InstallState;
    if (state.status !== 'installed' || !state.packageId) continue;
    const version = (state.activeVersion ?? '').trim();
    if (!version) continue;
    const entries = listUiEntries(state.packageId);
    if (runtimeLooksComplete(state.packageId, version, entries)) continue;
    const repair = pickRepairVersion(state.packageId, entries);
    if (!repair || repair === version) {
      console.warn(`[repair] ${state.packageId}@${version} UI runtime incomplete; no repair version found.`);
      continue;
    }
    const next = { ...state, activeVersion: repair, updatedAt: new Date().toISOString() };
    fs.writeFileSync(filePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    console.log(`[repair] ${state.packageId}: ${version} → ${repair}`);
    fixed += 1;
  }
  if (fixed === 0) console.log('[repair] all installed package UI runtimes look OK.');
  else console.log(`[repair] updated ${fixed} install-state file(s). Refresh the browser or restart dev.`);
};

main();