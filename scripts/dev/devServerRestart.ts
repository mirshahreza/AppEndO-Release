import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { portsForOperatorDevApi } from '../../src/shared/lib/operatorDevPortPolicy';
import { reclaimOperatorDevLineIfOccupied } from '../../src/server/utils/reclaimOperatorDevLine';
import { isTcpPortInUse } from '../../src/server/utils/tcpPort';

export const DEV_PORT_START = 1000;
export const DEV_PORT_END = 1019;

/** Chat slot n uses port 1000+n. Vite HMR stays at that port plus 100 (1100–1119). */
export function devPorts(): number[] {
  return Array.from({ length: DEV_PORT_END - DEV_PORT_START + 1 }, (_, index) => DEV_PORT_START + index);
}

export function pidCommandMatchesRepo(command: string, repoRoot: string): boolean {
  return command.includes(repoRoot);
}

export function formatReadyLine(port: number, elapsedMs: number): string {
  return `[dev-server] /api/ready on port ${port} in ${elapsedMs}ms`;
}

/**
 * Paths that are pulled into `dist/server.dev.cjs` for package UI compile shims but do not
 * require recycling the Node process when they change during Vite HMR (client owns the update).
 */
export const DEV_SERVER_CLIENT_ONLY_WATCH_PREFIXES = [
  'src/layouts/',
  'src/shared/ui/',
  'src/app/',
  'src/features/',
  'src/widgets/',
  'src/pages/',
  'src/contexts/',
  'src/domain/component-designer/',
] as const;

export function normalizeWatchPathForRepo(filePath: string, repoRoot: string): string {
  const normalized = path.normalize(filePath);
  const relative = path.isAbsolute(normalized)
    ? path.relative(repoRoot, normalized)
    : normalized;
  return relative.split(path.sep).join('/');
}

export function isDevServerClientOnlyWatchPath(repoRelativePosix: string): boolean {
  return DEV_SERVER_CLIENT_ONLY_WATCH_PREFIXES.some((prefix) => repoRelativePosix.startsWith(prefix));
}

/** Ignore noisy or non-server sources under `src/server` watch roots (Windows fs.watch churn). */
export function shouldWatchDevServerSourcePath(repoRelativePosix: string): boolean {
  const normalized = repoRelativePosix.replace(/\\/g, '/');
  if (normalized.includes('/__tests__/')) return false;
  if (normalized.endsWith('.test.ts') || normalized.endsWith('.test.tsx')) return false;
  if (normalized.endsWith('.md') || normalized.endsWith('.map')) return false;
  return /\.(?:ts|mts|js|cjs|json)$/.test(normalized);
}

export function shouldRestartDevServerAfterWatchBuild(
  changedRepoRelativePosixPaths: string[],
  options?: { isInitialBuild?: boolean },
): boolean {
  if (options?.isInitialBuild) {
    return true;
  }
  if (changedRepoRelativePosixPaths.length === 0) {
    return false;
  }
  return changedRepoRelativePosixPaths.some((changed) => !isDevServerClientOnlyWatchPath(changed));
}

async function waitForChildExit(
  proc: ChildProcess,
  timeoutMs: number,
  sleep: (ms: number) => Promise<void>,
): Promise<void> {
  if (proc.exitCode !== null) {
    return;
  }
  await Promise.race([
    new Promise<void>((resolve) => {
      proc.once('exit', () => resolve());
    }),
    sleep(timeoutMs),
  ]);
}

async function waitForListenPortReleased(
  port: number,
  timeoutMs: number,
  sleep: (ms: number) => Promise<void>,
): Promise<boolean> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (!(await isTcpPortInUse(port))) {
      return true;
    }
    await sleep(150);
  }
  return false;
}

type SpawnLike = (
  command: string,
  args: string[],
  options: { stdio: 'inherit'; env: NodeJS.ProcessEnv },
) => ChildProcess;

export function createDevServerRestarter(options: {
  nodePath: string;
  outfile: string;
  port: number;
  spawnChild?: SpawnLike;
  fetchReady?: (port: number) => Promise<boolean>;
  log?: (line: string) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}): { restart: () => void; stop: () => void } {
  let child: ChildProcess | null = null;
  let generation = 0;
  const log = options.log ?? ((line: string) => console.log(line));
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const fetchReady = options.fetchReady ?? (async (port: number) => {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/ready`);
      return response.ok;
    } catch {
      return false;
    }
  });
  const spawnChild = options.spawnChild ?? ((command, args, spawnOptions) => spawn(command, args, spawnOptions));

  return {
    restart() {
      const current = ++generation;
      void (async () => {
        const started = now();
        const dying = child;
        if (dying && dying.exitCode === null) {
          dying.kill('SIGTERM');
          await waitForChildExit(dying, 8_000, sleep);
        }
        const { hmr, viteChild } = portsForOperatorDevApi(options.port);
        await reclaimOperatorDevLineIfOccupied({ apiPort: options.port, hmrPort: hmr });
        await waitForListenPortReleased(options.port, 8_000, sleep);
        await waitForListenPortReleased(viteChild, 6_000, sleep);
        if (current !== generation) {
          return;
        }
        child = spawnChild(options.nodePath, [options.outfile], {
          stdio: 'inherit',
          env: { ...process.env, PORT: String(options.port) },
        });
        const deadline = started + 90_000;
        while (current === generation && now() < deadline) {
          let ready = false;
          try {
            ready = await fetchReady(options.port);
          } catch {
            ready = false;
          }
          if (ready && current === generation) {
            log(formatReadyLine(options.port, Math.max(0, now() - started)));
            return;
          }
          await sleep(500);
        }
      })();
    },
    stop() {
      generation += 1;
      if (child && child.exitCode === null) child.kill('SIGTERM');
    },
  };
}
