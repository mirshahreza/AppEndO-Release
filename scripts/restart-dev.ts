import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { removePendingInstallSqliteLeftovers } from './lib/sqliteInstallResetFiles';
import { stopOperatorDevProcesses, VITE_WS_PORTS } from './lib/operatorDevProcessStop';
import {
  collectStrictDevLinePorts,
  isOperatorDevPortStrict,
  OPERATOR_DEV_API_PORTS,
} from '../src/shared/lib/operatorDevPortPolicy';
import {
  ensureCloneDevLine,
  resolveCloneProfileFromSettingsPath,
} from './release-cut/ensure-clone-dev-line';

const resolveActiveSettingsPath = (): string => {
  const fromEnv = process.env.APPENDO_SETTINGS_PATH?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) {
    return fromEnv;
  }
  return path.join(process.cwd(), 'settings.json');
};
const PORT_SCAN_ATTEMPTS = 25;

type RestartMode = 'dev' | 'prod';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

const readRuntimePorts = (): { basePort: number; hmrPort: number } => {
  let basePort = 3000;
  let configuredHmrPort = 0;

  const settingsPath = resolveActiveSettingsPath();
  if (fs.existsSync(settingsPath)) {
    try {
      const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as {
        runtime?: { port?: unknown; hmrPort?: unknown };
      };
      const parsedPort = Number(settings.runtime?.port);
      if (Number.isFinite(parsedPort) && parsedPort > 0) {
        basePort = parsedPort;
      }
      const parsedHmrPort = Number(settings.runtime?.hmrPort);
      if (Number.isFinite(parsedHmrPort) && parsedHmrPort > 0) {
        configuredHmrPort = parsedHmrPort;
      }
    } catch {
      // Fall back to defaults when settings.json is temporarily invalid.
    }
  }

  return {
    basePort,
    hmrPort: configuredHmrPort > 0 ? configuredHmrPort : basePort + 100,
  };
};

const collectTargetPorts = (basePort: number, hmrPort: number): number[] => {
  if (isOperatorDevPortStrict()) {
    return [...new Set([...collectStrictDevLinePorts(basePort, hmrPort), ...VITE_WS_PORTS])];
  }

  const ports = new Set<number>(VITE_WS_PORTS);
  for (let offset = 0; offset < PORT_SCAN_ATTEMPTS; offset += 1) {
    ports.add(basePort + offset);
  }
  for (let offset = 0; offset < PORT_SCAN_ATTEMPTS; offset += 1) {
    ports.add(hmrPort + offset);
  }
  for (let offset = 0; offset < PORT_SCAN_ATTEMPTS; offset += 1) {
    ports.add(basePort + 200 + offset);
  }
  return [...ports];
};

const stopExistingServer = (ports: number[]): void => {
  stopOperatorDevProcesses(ports);
};

const parseMode = (argv: string[]): RestartMode => {
  const value = argv[2]?.trim().toLowerCase();
  if (value === 'prod' || value === 'production' || value === 'start') {
    return 'prod';
  }
  return 'dev';
};

const startVerticalProductDossierBundleWatcher = (): void => {
  if (process.env.APPENDO_SKIP_VERTICAL_PRODUCT_UI_WATCH?.trim() === '1') {
    console.log('[AppEndO] private-vertical package UI bundle watcher skipped (APPENDO_SKIP_VERTICAL_PRODUCT_UI_WATCH=1).');
    return;
  }
  const runtimeRoot = path.join(process.cwd(), 'packages-storage', 'runtimes', 'private-vertical');
  if (!fs.existsSync(runtimeRoot)) {
    return;
  }

  const spawnWatcher = () => {
    const watcher = spawn('npm run private-vertical:watch-dossier-view-bundle', {
      cwd: process.cwd(),
      stdio: 'inherit',
      env: process.env,
      shell: true,
    });

    watcher.on('exit', (code) => {
      if (code !== 0 && code !== null) {
        console.warn(`[AppEndO] private-vertical dossier bundle watcher exited (${code}).`);
      }
    });

    console.log('[AppEndO] private-vertical package UI bundle watcher started (package pages sync from src on save).');
  };

  // Defer watcher startup so Windows fs.watch storms + esbuild refresh do not wedge the Vite child during studio boot.
  const watcherDelayMs = 120_000;
  console.log(
    `[AppEndO] private-vertical package UI bundle watcher scheduled in ${Math.round(watcherDelayMs / 1000)}s (SPA boot first).`,
  );
  setTimeout(spawnWatcher, watcherDelayMs);
};

const startServer = (mode: RestartMode): void => {
  if (mode === 'dev') {
    startVerticalProductDossierBundleWatcher();
  }

  // `dev` itself routes through this script — start the server entry only (no recursion / no PWA regen).
  const tsxCli = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const child = mode === 'prod'
    ? spawn('npm run start', {
      cwd: process.cwd(),
      stdio: 'inherit',
      env: process.env,
      shell: true,
    })
    : spawn(process.execPath, [tsxCli, 'scripts/build-server-bundle.ts', '--watch'], {
      cwd: process.cwd(),
      stdio: 'inherit',
      env: process.env,
    });

  if (mode === 'dev') {
    console.log('[AppEndO] Starting dev:server (tsx build-server-bundle --watch)…');
  } else {
    console.log('[AppEndO] Starting npm run start…');
  }

  child.on('exit', (code, signal) => {
    const { basePort, hmrPort } = readRuntimePorts();
    const targetPorts = collectTargetPorts(basePort, hmrPort);
    stopExistingServer(targetPorts);

    if (signal) {
      console.error(`[AppEndO] Server process stopped (${signal}).`);
      process.kill(process.pid, signal);
      return;
    }
    if (code !== 0 && code !== null) {
      console.error(
        `[AppEndO] Server process exited with code ${code}. Run "npm run dev:server" alone to see the full startup error.`,
      );
    }
    process.exit(code ?? 0);
  });

  child.on('error', (error) => {
    console.error('[AppEndO] Failed to start server:', error.message);
    process.exit(1);
  });
};

const main = async (): Promise<void> => {
  const mode = parseMode(process.argv);
  const { basePort, hmrPort } = readRuntimePorts();
  const targetPorts = collectTargetPorts(basePort, hmrPort);

  console.log('[AppEndO] Restart requested.');
  console.log(`[AppEndO] Mode: ${mode}`);
  if (isOperatorDevPortStrict()) {
    const slot = collectStrictDevLinePorts(basePort, hmrPort);
    console.log(`[AppEndO] Stopping this dev line only (API ${slot[0]}, HMR ${slot[1]}, Vite ${slot[2]})…`);
  } else {
    console.log(`[AppEndO] Stopping existing AppEndO processes (ports ${basePort}-${basePort + PORT_SCAN_ATTEMPTS - 1}, HMR ${hmrPort}+)…`);
  }

  stopExistingServer(targetPorts);

  await sleep(800);
  stopExistingServer(targetPorts);
  await sleep(400);

  const lockedSqlite = removePendingInstallSqliteLeftovers({
    settingsPath: resolveActiveSettingsPath(),
    backupPath: path.join(process.cwd(), 'settings.json.install-backup'),
  });
  if (lockedSqlite.length > 0) {
    console.warn('[AppEndO] Could not remove leftover SQLite files after stop:');
    for (const filePath of lockedSqlite) {
      console.warn(`[AppEndO]   ${filePath}`);
    }
  }

  if (mode === 'dev' && process.env.APPENDO_SKIP_CLONE_ENSURE_DEV !== '1') {
    const settingsPath = resolveActiveSettingsPath();
    const profile =
      resolveCloneProfileFromSettingsPath(settingsPath)
      ?? (basePort === OPERATOR_DEV_API_PORTS['private-vertical']
        ? 'private-vertical'
        : basePort === OPERATOR_DEV_API_PORTS.releaseOss
          ? 'oss'
          : null);
    if (profile) {
      console.log(`[AppEndO] Ensuring clone dev line (${profile}) before listen…`);
      ensureCloneDevLine({ profileId: profile });
    }
  }

  startServer(mode);
};

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error('[AppEndO] Restart failed:', message);
  process.exit(1);
});
