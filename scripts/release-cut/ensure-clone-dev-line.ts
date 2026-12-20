#!/usr/bin/env tsx
/**
 * Prepare a clone-line dev settings file + DB so `npm run restart` on :3100 / :3200
 * boots full runtime (not install-pending). Safe to call repeatedly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { ReleaseCutCloneProfileId } from './releaseCutCloneProfiles';
import { RELEASE_CUT_CLONE_PROFILES } from './releaseCutCloneProfiles';
import { isInstallComplete } from '../../src/server/db/installSettingsStore';
import { runNpmScript } from './npmRunner';

const MONOREPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function parseProfile(argv: string[]): ReleaseCutCloneProfileId {
  const idx = argv.indexOf('--profile');
  const fromFlag = idx >= 0 ? argv[idx + 1] : undefined;
  const positional = argv.find((a) => a === 'oss' || a === 'private-vertical');
  const profile = fromFlag ?? positional;
  if (!profile || !RELEASE_CUT_CLONE_PROFILES[profile as ReleaseCutCloneProfileId]) {
    throw new Error('Usage: clone:ensure-dev -- --profile oss|private-vertical [--sync-schema]');
  }
  return profile as ReleaseCutCloneProfileId;
}

function cloneRepoRoot(profileId: ReleaseCutCloneProfileId): string {
  const repoName = profileId === 'oss' ? 'AppEndO-Release' : 'AppEndO-private-vertical';
  return path.join(MONOREPO_ROOT, '..', repoName);
}

export function cloneSourceSettingsPath(profileId: ReleaseCutCloneProfileId): string {
  return path.join(cloneRepoRoot(profileId), 'source', 'settings.json');
}

export function resolveCloneProfileFromSettingsPath(settingsPath: string): ReleaseCutCloneProfileId | null {
  const normalized = path.normalize(settingsPath).toLowerCase();
  if (normalized.includes(`${path.sep}appendo-private-vertical${path.sep}`)) {
    return 'private-vertical';
  }
  if (normalized.includes(`${path.sep}appendo-release${path.sep}`)) {
    return 'oss';
  }
  return null;
}

function runBootstrapFromCloneRoot(profileId: ReleaseCutCloneProfileId): void {
  const cloneRoot = cloneRepoRoot(profileId);
  if (!fs.existsSync(cloneRoot)) {
    throw new Error(`Missing clone repo at ${cloneRoot}`);
  }
  const tsxBin = path.join(MONOREPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const script = path.join(MONOREPO_ROOT, 'scripts', 'release-cut', 'bootstrap-clone-profile.ts');
  const child = spawnSync(
    process.execPath,
    [tsxBin, script, '--profile', profileId, '--inherit-credentials'],
    { cwd: cloneRoot, encoding: 'utf8', stdio: 'inherit', env: process.env },
  );
  if (child.status !== 0) {
    throw new Error(`bootstrap-clone-profile (${profileId}) failed`);
  }
}

export function ensureCloneDevLine(options: {
  profileId: ReleaseCutCloneProfileId;
  syncSchema?: boolean;
}): void {
  const settingsPath = cloneSourceSettingsPath(options.profileId);

  if (!fs.existsSync(settingsPath)) {
    console.log(`[clone:ensure-dev] Creating ${settingsPath}…`);
    runBootstrapFromCloneRoot(options.profileId);
  }

  const pending = !isInstallComplete(settingsPath);
  const sync = options.syncSchema === true;

  if (pending || sync) {
    const reason = pending ? 'install incomplete' : 'schema sync requested';
    console.log(`[clone:ensure-dev] profile=${options.profileId} (${reason}) → clone:provision…`);
    const result = runNpmScript('clone:provision', {
      cwd: MONOREPO_ROOT,
      extraArgs: ['--profile', options.profileId],
    });
    if (!result.ok) {
      throw new Error(`clone:provision failed for profile=${options.profileId}`);
    }
    return;
  }

  console.log(`[clone:ensure-dev] profile=${options.profileId} ready (${settingsPath}).`);
}

export function syncVerticalProductCloneDevAfterPublish(repoRoot: string): void {
  if (process.env.APPENDO_SKIP_CLONE_DEV_SYNC === '1') {
    return;
  }
  const settingsPath = path.join(repoRoot, '..', 'AppEndO-private-vertical', 'source', 'settings.json');
  if (!fs.existsSync(settingsPath) || !isInstallComplete(settingsPath)) {
    console.log(
      '[release] private-vertical clone dev DB sync skipped (no settings or install not finished — first `restart` on :3200 will provision).',
    );
    return;
  }
  console.log('[release] Syncing local AppEndOVerticalProduct DB with monorepo toolchain…');
  const result = runNpmScript('clone:provision', {
    cwd: repoRoot,
    extraArgs: ['--profile', 'private-vertical'],
  });
  if (!result.ok) {
    console.warn(
      '[release] private-vertical clone dev DB sync failed — run: npm run clone:provision -- --profile private-vertical',
    );
  }
}

function main(): void {
  const profileId = parseProfile(process.argv.slice(2));
  const syncSchema = process.argv.includes('--sync-schema');
  ensureCloneDevLine({ profileId, syncSchema });
}

const isMain =
  process.argv[1] != null &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isMain) {
  try {
    main();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[clone:ensure-dev] failed: ${message}`);
    process.exitCode = 1;
  }
}