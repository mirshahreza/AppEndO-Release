/**
 * Production client + server bundle. Reuses Vite output when UI inputs are unchanged
 * (same stamp as release P6 — see scripts/release-cut/platformUiBuild.ts).
 */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { precompressDistAssets } from './precompress-dist-assets';
import {
  decidePlatformUiBuild,
  hashPlatformUiInputs,
  platformUiBuildForceRequested,
  platformUiDistReuseBlocker,
  readPlatformUiBuildStamp,
  recompressReusedDist,
  requestedPrecompress,
  writePlatformUiBuildStamp,
} from './release-cut/platformUiBuild';

const root = process.cwd();

export type BuildAppPlan =
  | { action: 'full'; reason: string }
  | { action: 'reuse-ui'; reason: string };

export function planBuildApp(
  repoRoot: string,
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): BuildAppPlan {
  const force = platformUiBuildForceRequested(argv, env);
  const currentHash = hashPlatformUiInputs(repoRoot);
  const stamp = readPlatformUiBuildStamp(repoRoot);
  const decision = decidePlatformUiBuild({
    force,
    currentHash,
    stampHash: stamp?.hash ?? null,
    distBlocker: platformUiDistReuseBlocker(path.join(repoRoot, 'dist')),
  });
  return decision.action === 'reuse'
    ? { action: 'reuse-ui', reason: decision.reason }
    : { action: 'full', reason: decision.reason };
}

const nodeWithTsx = (scriptRel: string): void => {
  const child = spawnSync(process.execPath, ['--import', 'tsx', scriptRel], {
    cwd: root,
    env: process.env,
    encoding: 'utf8',
    stdio: 'inherit',
  });
  if (child.status !== 0) {
    process.exit(child.status ?? 1);
  }
};

const runNodeScript = (scriptRel: string): void => {
  const child = spawnSync(process.execPath, [scriptRel], {
    cwd: root,
    env: process.env,
    encoding: 'utf8',
    stdio: 'inherit',
  });
  if (child.status !== 0) {
    process.exit(child.status ?? 1);
  }
};

/**
 * The client build holds every module a package may import (#111) and outgrows Node's default heap.
 * An explicit --max-old-space-size in NODE_OPTIONS wins.
 */
const VITE_BUILD_HEAP_MB = 8192;

export const viteBuildNodeArgs = (nodeOptions = process.env.NODE_OPTIONS ?? ''): string[] =>
  /--max-old-space-size/.test(nodeOptions) ? [] : [`--max-old-space-size=${VITE_BUILD_HEAP_MB}`];

const runViteBuild = (): void => {
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawnSync(process.execPath, [...viteBuildNodeArgs(), viteBin, 'build'], {
    cwd: root,
    env: process.env,
    encoding: 'utf8',
    stdio: 'inherit',
  });
  if (child.status !== 0) {
    process.exit(child.status ?? 1);
  }
};

const runServerBundle = (): Promise<void> => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/build-server-bundle.ts'], {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
  });
  child.on('error', reject);
  child.on('exit', (code) => {
    if (code === 0) resolve();
    else reject(new Error(`[build-app] server bundle failed (exit ${code ?? 'unknown'})`));
  });
});

const runPostViteArtifacts = async (): Promise<void> => {
  await Promise.all([precompressDistAssets(root), runServerBundle()]);
};

export async function runBuildApp(
  repoRoot: string = root,
  argv: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const plan = planBuildApp(repoRoot, argv, env);
  if (plan.action === 'reuse-ui') {
    console.log(`[build-app] Reusing client dist (${plan.reason}); rebuilding server bundle only.`);
    const [recompressed] = await Promise.all([recompressReusedDist(repoRoot, env), runServerBundle()]);
    if (recompressed) console.log('[build-app] The reused client carried fast CI compression; compressed it again in full.');
    nodeWithTsx('scripts/write-package-ui-internal-exports.ts');
    return;
  }

  console.log(`[build-app] Full UI build (${plan.reason}).`);
  nodeWithTsx('scripts/codegen-assets-attribution.ts');
  runNodeScript('scripts/pwa-assets.mjs');
  runViteBuild();
  const currentHash = hashPlatformUiInputs(repoRoot);
  writePlatformUiBuildStamp(repoRoot, currentHash);
  await runPostViteArtifacts();
  writePlatformUiBuildStamp(repoRoot, currentHash, requestedPrecompress(env));
  nodeWithTsx('scripts/write-package-ui-internal-exports.ts');
}

const invokedAsCli = (): boolean => {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === fileURLToPath(import.meta.url);
};

if (invokedAsCli()) {
  runBuildApp().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[build-app] Failed:', message);
    process.exit(1);
  });
}