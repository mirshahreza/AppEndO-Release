import fs from 'node:fs';
// Copy-only boot reads the database version and does not reinstall.
import path from 'node:path';
import { loadAuthSecrets } from '../config/authSecrets';
import { readRuntimeSettings } from '../config/settingsFile';
import {
  deployBootstrapEnvIntent,
  mergeDeploySecrets,
  missingFreshInstallFields,
  parseDeploySecretsFile,
  postInstallHookForced,
  postInstallHookRequested,
  secretsFromEnv,
  type DeployBootstrapSecrets,
} from '../../../scripts/deploy/bootstrapPlan';
import { applyNestedDeployLayoutEnv, resolveDeploySettingsPath } from '../../../scripts/deploy/deployLayout';
import { findDeploySnapshotRoot } from '../../../scripts/deploy/resolveDeployRoot';
import { isDeployCopyOnlyMode } from '../../../scripts/deploy/bootstrapPlan';
import { isVerticalProductHostPageKey } from '../verticals/serverVerticalImportBridge';
import {
  ensureDeploySettingsFile,
  prepareSettingsDocument,
  readSettingsDocument,
  writeSettingsDocument,
} from '../../../scripts/deploy/prepareDeploySettings';
import { SQL_INSTALL_ORDER } from '../verticals/serverVerticalImportBridge';
import { bootStampMatchesCurrentFingerprint } from '../verticals/serverVerticalImportBridge';
import { resolveVerticalPhase1DbInstallDir } from '../verticals/serverVerticalImportBridge';

let prepError: string | null = null;

const bootSeedAlreadyCurrent = (deployRoot: string): boolean => {
  if (isDeployCopyOnlyMode()) return true;
  return bootStampMatchesCurrentFingerprint(
    resolveVerticalPhase1DbInstallDir({ cwd: deployRoot }),
    SQL_INSTALL_ORDER,
    deployRoot,
  );
};

/** One designer/registry copy per process. Boot used to seed in bootstrap and again while publishing. */
const completedBootSeeds = new Set<string>();

const bootSeedKey = (kind: string, deployRoot: string): string => (
  `${kind}:${path.resolve(deployRoot)}`
);

const claimBootSeed = (kind: string, deployRoot: string): boolean => {
  const key = bootSeedKey(kind, deployRoot);
  if (completedBootSeeds.has(key)) return false;
  completedBootSeeds.add(key);
  return true;
};

/**
 * First boot runs from the snapshot root. Mounts, route bindings, and shells ship
 * under source/workspace/platform-registry. The live tree is cwd/workspace/platform-registry.
 * Copy missing files only. The rest of source/workspace is dev output and is left alone.
 */
function resolveLivePlatformRegistryDir(deployRoot: string): string {
  return path.join(deployRoot, 'workspace', 'platform-registry');
}

function countVerticalProductPageModuleFiles(pageModulesDir: string): number {
  if (!fs.existsSync(pageModulesDir)) return 0;
  return fs.readdirSync(pageModulesDir).filter((name) => name.endsWith('.json') && name.startsWith('vertical-')).length;
}

function resolveVerticalProductRegistrySnapshotDir(deployRoot: string): string {
  const candidates = [
    path.join(deployRoot, 'source', 'scripts', 'private-vertical-pack', 'registry-snapshot'),
    path.join(deployRoot, 'scripts', 'private-vertical-pack', 'registry-snapshot'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'page-modules'))) return candidate;
  }
  return candidates[0];
}

/** Deploy script mirrors `registry-snapshot` (51+ vertical page-modules), not only source/workspace rows. */
export function seedVerticalProductRegistryFromReleaseSnapshot(
  deployRoot: string,
  options?: { forceOverlay?: boolean },
): number {
  if (!options?.forceOverlay && bootSeedAlreadyCurrent(deployRoot)) return 0;
  if (!options?.forceOverlay && !claimBootSeed('vertical-registry-snapshot', deployRoot)) return 0;
  const snapshotRoot = resolveVerticalProductRegistrySnapshotDir(deployRoot);
  const snapshotModules = path.join(snapshotRoot, 'page-modules');
  const targetRegistry = resolveLivePlatformRegistryDir(deployRoot);
  if (!fs.existsSync(snapshotModules)) return 0;
  const snapshotVertical = countVerticalProductPageModuleFiles(snapshotModules);
  const liveVertical = countVerticalProductPageModuleFiles(path.join(targetRegistry, 'page-modules'));
  if (!options?.forceOverlay && snapshotVertical <= liveVertical) return 0;

  let copied = 0;
  const targetModules = path.join(targetRegistry, 'page-modules');
  fs.mkdirSync(targetModules, { recursive: true });
  for (const fileName of fs.readdirSync(snapshotModules)) {
    if (!fileName.endsWith('.json')) continue;
    fs.copyFileSync(path.join(snapshotModules, fileName), path.join(targetModules, fileName));
    copied += 1;
  }

  const snapshotBindings = path.join(snapshotRoot, 'route-bindings');
  const targetBindings = path.join(targetRegistry, 'route-bindings');
  if (fs.existsSync(snapshotBindings)) {
    fs.mkdirSync(targetBindings, { recursive: true });
    for (const fileName of fs.readdirSync(snapshotBindings)) {
      if (!fileName.endsWith('.json')) continue;
      fs.copyFileSync(path.join(snapshotBindings, fileName), path.join(targetBindings, fileName));
      copied += 1;
    }
  }

  const snapshotNav = path.join(snapshotRoot, 'navigation', 'private-vertical.json');
  const targetNav = path.join(targetRegistry, 'navigation', 'private-vertical.json');
  if (fs.existsSync(snapshotNav)) {
    fs.mkdirSync(path.dirname(targetNav), { recursive: true });
    fs.copyFileSync(snapshotNav, targetNav);
    copied += 1;
  }

  const snapshotShell = path.join(snapshotRoot, 'shells', 'private-vertical.json');
  const targetShell = path.join(targetRegistry, 'shells', 'private-vertical.json');
  if (fs.existsSync(snapshotShell)) {
    fs.mkdirSync(path.dirname(targetShell), { recursive: true });
    fs.copyFileSync(snapshotShell, targetShell);
    copied += 1;
  }

  if (copied > 0) {
    console.log(
      `[deploy:bootstrap] Seeded ${copied} private-vertical registry row(s) from release registry-snapshot.`,
    );
  }
  return copied;
}

export function seedSnapshotPlatformRegistry(deployRoot: string): number {
  if (bootSeedAlreadyCurrent(deployRoot)) return 0;
  if (!claimBootSeed('platform-registry', deployRoot)) return 0;
  const source = path.join(deployRoot, 'source', 'workspace', 'platform-registry');
  const target = resolveLivePlatformRegistryDir(deployRoot);
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) return 0;
  const copied = copyMissingTree(source, target) + overlayVerticalProductRegistryFromSource(source, target);
  if (copied > 0) {
    console.log(
      `[deploy:bootstrap] Seeded ${copied} platform-registry file(s) from source/workspace/platform-registry.`,
    );
  }
  return copied;
}

const DESIGNER_SYNC_SKIP_DIRS = new Set(['audit', 'preview-logs']);

function countVerticalProductDesignerPublishEntries(indexPath: string): number {
  if (!fs.existsSync(indexPath)) return 0;
  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as { components?: Record<string, unknown> };
    return Object.keys(parsed.components ?? {}).filter((key) => key.includes('vertical-')).length;
  } catch {
    return 0;
  }
}

function designerPublishTreeNeedsSeed(deployRoot: string): boolean {
  const sourceIndex = path.join(deployRoot, 'source', 'workspace', 'designer', 'publish', 'index.json');
  if (!fs.existsSync(sourceIndex)) return false;
  const liveIndex = path.join(deployRoot, 'workspace', 'designer', 'publish', 'index.json');
  if (!fs.existsSync(liveIndex)) return true;
  const sourceVertical = countVerticalProductDesignerPublishEntries(sourceIndex);
  const liveVertical = countVerticalProductDesignerPublishEntries(liveIndex);
  return sourceVertical > liveVertical;
}

function overlayDesignerTreeFromSource(sourceDir: string, targetDir: string): number {
  let copied = 0;
  if (!fs.existsSync(sourceDir)) return 0;
  fs.mkdirSync(targetDir, { recursive: true });
  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    if (entry.isDirectory() && DESIGNER_SYNC_SKIP_DIRS.has(entry.name)) continue;
    const from = path.join(sourceDir, entry.name);
    const to = path.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      copied += overlayDesignerTreeFromSource(from, to);
      continue;
    }
    if (!entry.isFile()) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    copied += 1;
  }
  return copied;
}

/**
 * Release artifact ships private-vertical designer publish + snapshots under source/workspace/designer.
 * A carried or stale workspace/designer tree can miss versions (Version not found on portal pages).
 */
const DATA_API_WORKSPACE_SUBDIRS = ['edge-models', 'edge-apis', 'edge-model-studio-meta'] as const;

const DATA_API_WORKSPACE_SENTINELS: Record<(typeof DATA_API_WORKSPACE_SUBDIRS)[number], string> = {
  'edge-models': 'em_784d292c4bbcac55.json',
  'edge-apis': 'ea_08ae025536ff8bf9.json',
  'edge-model-studio-meta': 'em_784d292c4bbcac55.json',
};

/**
 * Nakhebin/member grids call published edge models + server functions under workspace/.
 * Copy-only deploys must overlay these from the release artifact (like designer publish).
 */
function seedVerticalProductDataApiWorkspaceFromRelease(
  deployRoot: string,
  options?: { forceOverlay?: boolean },
): number {
  const force = options?.forceOverlay === true;
  let copied = 0;
  const liveRoot = path.join(deployRoot, 'workspace');
  const sourceRoot = path.join(deployRoot, 'source', 'workspace');

  for (const sub of DATA_API_WORKSPACE_SUBDIRS) {
    const sourceDir = path.join(sourceRoot, sub);
    const targetDir = path.join(liveRoot, sub);
    if (!fs.existsSync(sourceDir)) {
      continue;
    }
    if (force) {
      copied += overlayDesignerTreeFromSource(sourceDir, targetDir);
      continue;
    }
    const sentinel = path.join(targetDir, DATA_API_WORKSPACE_SENTINELS[sub]);
    if (!fs.existsSync(sentinel)) {
      copied += overlayDesignerTreeFromSource(sourceDir, targetDir);
    }
  }

  const sourceCustom = path.join(sourceRoot, 'server-functions', 'custom');
  const targetCustom = path.join(liveRoot, 'server-functions', 'custom');
  if (fs.existsSync(sourceCustom)) {
    fs.mkdirSync(targetCustom, { recursive: true });
    for (const fileName of fs.readdirSync(sourceCustom)) {
      if (!fileName.startsWith('vertical-')) {
        continue;
      }
      const from = path.join(sourceCustom, fileName);
      const to = path.join(targetCustom, fileName);
      if (!force && fs.existsSync(to)) {
        continue;
      }
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
      copied += 1;
    }
  }

  if (copied > 0) {
    console.log(`[deploy:bootstrap] Seeded ${copied} private-vertical Data API workspace file(s) from release artifact.`);
  }
  return copied;
}

export function seedSnapshotDesigner(deployRoot: string, options?: { forceOverlay?: boolean }): number {
  if (!options?.forceOverlay && bootSeedAlreadyCurrent(deployRoot)) return 0;
  if (!options?.forceOverlay && !claimBootSeed('designer', deployRoot)) return 0;
  const sourcePublish = path.join(deployRoot, 'source', 'workspace', 'designer', 'publish', 'index.json');
  if (!fs.existsSync(sourcePublish)) return 0;
  if (!options?.forceOverlay && !designerPublishTreeNeedsSeed(deployRoot)) return 0;
  const source = path.join(deployRoot, 'source', 'workspace', 'designer');
  const target = path.join(deployRoot, 'workspace', 'designer');
  const copied = overlayDesignerTreeFromSource(source, target);
  if (copied > 0) {
    console.log(
      `[deploy:bootstrap] Seeded ${copied} designer file(s) from source/workspace/designer.`,
    );
  }
  return copied;
}

/** Copy-only private-vertical hosts: registry + designer always come from the release artifact, never a carried workspace. */
export function seedDeployRuntimeWorkspaceFromReleaseArtifact(deployRoot: string): number {
  if (bootSeedAlreadyCurrent(deployRoot)) return 0;
  if (!claimBootSeed('release-artifact', deployRoot)) return 0;
  const force = { forceOverlay: true as const };
  const copied = seedVerticalProductRegistryFromReleaseSnapshot(deployRoot, force)
    + seedSnapshotDesigner(deployRoot, force)
    + seedVerticalProductDataApiWorkspaceFromRelease(deployRoot, force);
  const snapshotVertical = countVerticalProductPageModuleFiles(
    path.join(resolveVerticalProductRegistrySnapshotDir(deployRoot), 'page-modules'),
  );
  const liveVertical = countVerticalProductPageModuleFiles(
    path.join(resolveLivePlatformRegistryDir(deployRoot), 'page-modules'),
  );
  if (snapshotVertical > 0 && liveVertical < snapshotVertical) {
    console.warn(
      `[deploy:bootstrap] private-vertical registry drift (${liveVertical} < ${snapshotVertical} vertical page-modules); re-seeding from snapshot.`,
    );
    return copied + seedVerticalProductRegistryFromReleaseSnapshot(deployRoot, force);
  }
  return copied;
}

/** Release upgrades: refresh private-vertical registry rows shipped in the artifact (overwrite stale live files). */
function overlayVerticalProductRegistryFromSource(sourceRegistry: string, targetRegistry: string): number {
  let copied = 0;
  const pageModulesSource = path.join(sourceRegistry, 'page-modules');
  const pageModulesTarget = path.join(targetRegistry, 'page-modules');
  if (fs.existsSync(pageModulesSource)) {
    fs.mkdirSync(pageModulesTarget, { recursive: true });
    for (const fileName of fs.readdirSync(pageModulesSource)) {
      if (!fileName.endsWith('.json')) continue;
      const pageKey = fileName.replace(/\.json$/, '');
      if (!isVerticalProductHostPageKey(pageKey)) continue;
      const from = path.join(pageModulesSource, fileName);
      const to = path.join(pageModulesTarget, fileName);
      fs.copyFileSync(from, to);
      copied += 1;
    }
  }

  const shellsSource = path.join(sourceRegistry, 'shells', 'private-vertical.json');
  const shellsTarget = path.join(targetRegistry, 'shells', 'private-vertical.json');
  if (fs.existsSync(shellsSource)) {
    fs.mkdirSync(path.dirname(shellsTarget), { recursive: true });
    fs.copyFileSync(shellsSource, shellsTarget);
    copied += 1;
  }

  const navSource = path.join(sourceRegistry, 'navigation', 'private-vertical.json');
  const navTarget = path.join(targetRegistry, 'navigation', 'private-vertical.json');
  if (fs.existsSync(navSource)) {
    fs.mkdirSync(path.dirname(navTarget), { recursive: true });
    fs.copyFileSync(navSource, navTarget);
    copied += 1;
  }

  return copied;
}

function copyMissingTree(sourceDir: string, targetDir: string): number {
  let copied = 0;
  fs.mkdirSync(targetDir, { recursive: true });
  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    const from = path.join(sourceDir, entry.name);
    const to = path.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      copied += copyMissingTree(from, to);
      continue;
    }
    if (!entry.isFile() || fs.existsSync(to)) continue;
    fs.copyFileSync(from, to);
    copied += 1;
  }
  return copied;
}

export function errorWithDetails(message: string, details?: string[]): Error & { details?: string[] } {
  const error = new Error(message) as Error & { details?: string[] };
  const lines = (details ?? []).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 0) error.details = lines;
  return error;
}

/** Append failure `details` that are not already part of the error message. */
export function formatDeployBootstrapFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (!error || typeof error !== 'object' || !('details' in error)) return message;
  const raw = (error as { details?: unknown }).details;
  if (!Array.isArray(raw)) return message;
  const extra = raw.filter((line): line is string => (
    typeof line === 'string' && line.trim().length > 0 && !message.includes(line)
  ));
  return extra.length > 0 ? `${message}\n${extra.join('\n')}` : message;
}

export { isDeploySnapshotRoot } from '../../../scripts/deploy/resolveDeployRoot';

/** Use settings.json secrets. The platform cache may still hold development placeholders. */
export function adoptSettingsFileJwtSecrets(settingsPath: string): void {
  const runtime = readRuntimeSettings(settingsPath);
  loadAuthSecrets({
    accessTokenSecret: runtime.accessTokenSecret,
    refreshTokenSecret: runtime.refreshTokenSecret,
  });
}

function takeDeployBootstrapPrepError(): string | null {
  const message = prepError;
  prepError = null;
  return message;
}

function installIsComplete(settings: Record<string, unknown>): boolean {
  const install = settings.install;
  if (!install || typeof install !== 'object') return false;
  return Boolean((install as { completedAt?: unknown }).completedAt);
}

function loadSecrets(env: NodeJS.ProcessEnv, cwd: string): DeployBootstrapSecrets {
  const fileArg = env.APPENDO_DEPLOY_SECRETS_FILE?.trim();
  if (fileArg) {
    const filePath = path.resolve(cwd, fileArg);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Secrets file not found: ${filePath}`);
    }
    return mergeDeploySecrets(parseDeploySecretsFile(fs.readFileSync(filePath, 'utf8')), secretsFromEnv(env));
  }
  return secretsFromEnv(env);
}

/**
 * Runs before JWT validation. On a deploy snapshot this materializes settings.json
 * so a fresh tree is install-pending, and so production secrets exist before listen.
 * It does not open a database and it does not run a post-install hook.
 */
export function applyDeployBootstrapSettingsBeforeBoot(
  cwd: string = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): void {
  prepError = null;
  const deployRoot = findDeploySnapshotRoot(cwd);
  if (!deployRoot) return;

  const settingsPath = resolveDeploySettingsPath(deployRoot);
  if (!fs.existsSync(settingsPath)) {
    try {
      ensureDeploySettingsFile(deployRoot);
    } catch (error: unknown) {
      prepError = error instanceof Error ? error.message : String(error);
      console.error(`[deploy:bootstrap] ${prepError}`);
      return;
    }
  }

  const current = readSettingsDocument(settingsPath);
  if (installIsComplete(current)) return;

  const intent = deployBootstrapEnvIntent(env);
  const productionRequested = env.APPENDO_DEPLOY_NODE_ENV === 'production'
    || env.NODE_ENV === 'production'
    || (current.runtime && typeof current.runtime === 'object'
      && (current.runtime as { nodeEnv?: string }).nodeEnv === 'production');

  let secrets: DeployBootstrapSecrets = {};
  if (intent === 'ready') {
    try {
      secrets = loadSecrets(env, cwd);
      const missing = missingFreshInstallFields(secrets);
      if (missing.length > 0) {
        throw new Error(
          `Fresh install needs ${missing.join(', ')}. Set them in the environment or APPENDO_DEPLOY_SECRETS_FILE.`,
        );
      }
    } catch (error: unknown) {
      prepError = error instanceof Error ? error.message : String(error);
      console.error(`[deploy:bootstrap] ${prepError}`);
      secrets = {};
    }
  } else if (intent === 'partial') {
    const missing = missingFreshInstallFields(secretsFromEnv(env));
    prepError = `Fresh install needs ${missing.join(', ')}. Set them in the environment or APPENDO_DEPLOY_SECRETS_FILE.`;
    console.error(`[deploy:bootstrap] ${prepError}`);
  }

  if (productionRequested && !secrets.nodeEnv) {
    secrets = { ...secrets, nodeEnv: 'production' };
  }

  if (intent !== 'ready' && !productionRequested) return;

  const prepared = prepareSettingsDocument({
    settings: current,
    secrets,
    installComplete: false,
  });
  const nextBody = `${JSON.stringify(prepared.settings, null, 2)}\n`;
  if (fs.readFileSync(settingsPath, 'utf8') !== nextBody) {
    writeSettingsDocument(settingsPath, prepared.settings);
  }
  if (prepared.rotatedJwtSecrets) {
    console.log('[deploy:bootstrap] Wrote production JWT secrets into settings.json.');
  }
}

export async function runServerFirstBootBootstrap(settingsPath: string): Promise<'ready' | 'pending'> {
  const blocked = takeDeployBootstrapPrepError();
  if (blocked) {
    console.error(`[deploy:bootstrap] First boot did not run. The server is staying in install-pending. ${blocked}`);
    return 'pending';
  }

  const deployRoot = findDeploySnapshotRoot(process.cwd());
  if (!deployRoot) return 'pending';
  if (deployBootstrapEnvIntent(process.env) !== 'ready') return 'pending';

  try {
    const secrets = loadSecrets(process.env, deployRoot);
    const restoreLayout = applyNestedDeployLayoutEnv(deployRoot);
    try {
      const deploySettingsPath = resolveDeploySettingsPath(deployRoot);
      const { runDeployBootstrap } = await import('../../../scripts/deploy/runDeployBootstrap');
      await runDeployBootstrap({
        deployRoot,
        settingsPath: deploySettingsPath,
        secrets,
        postInstall: postInstallHookRequested(process.env),
        forcePostInstall: postInstallHookForced(process.env),
        hookFailure: 'throw',
        invokedFromServer: true,
      });
    } finally {
      restoreLayout();
    }
    return 'ready';
  } catch (error: unknown) {
    const message = formatDeployBootstrapFailure(error);
    console.error(
      `[deploy:bootstrap] First boot failed. The server is staying in install-pending and will not exit. HTTP install stays closed in production. ${message}`,
    );
    return 'pending';
  }
}

/**
 * After a release swap, sync bundled package zips from MANIFEST.json when install is
 * already complete. Uses deploy root discovery (nested `source/` cwd) and parent
 * `packages-storage/` so private-vertical hosts match local dev without manual Package Manager steps.
 */
export async function runDeployUpgradePackageSync(settingsPath: string): Promise<void> {
  const deployRoot = findDeploySnapshotRoot(process.cwd());
  if (!deployRoot) return;

  const settings = readSettingsDocument(settingsPath);
  if (!installIsComplete(settings)) return;

  const restoreLayout = applyNestedDeployLayoutEnv(deployRoot);
  try {
    const deploySettingsPath = resolveDeploySettingsPath(deployRoot);
    const secrets = loadSecrets(process.env, deployRoot);
    const { runDeployBootstrap } = await import('../../../scripts/deploy/runDeployBootstrap');
    await runDeployBootstrap({
      deployRoot,
      settingsPath: deploySettingsPath,
      secrets,
      postInstall: postInstallHookRequested(process.env),
      forcePostInstall: postInstallHookForced(process.env),
      hookFailure: 'warn',
      invokedFromServer: true,
      packagesOnly: true,
    });
  } catch (error: unknown) {
    const message = formatDeployBootstrapFailure(error);
    console.error(`[deploy:bootstrap] Release upgrade package sync failed (server continues). ${message}`);
  } finally {
    restoreLayout();
  }
}
