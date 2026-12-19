import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SERVER_COMMAND_MARKERS = ['src/server/index.ts', 'dist/server.cjs', 'vite/bin/vite.js'];
/** Hung `tsc --noEmit` / project typecheck leftovers that pin multi‑GB RAM across restarts. */
const ORPHAN_TYPECHECK_MARKERS = ['tsc --noEmit', 'typescript/bin/tsc'];

export const VITE_WS_PORTS = [24678] as const;

const toPowershellRegexAlternation = (markers: string[]): string => markers
  .map((marker) => marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\//g, '[\\\\/]'))
  .join('|');

export type StopOperatorDevProcessesOptions = {
  /** Never kill these PIDs (e.g. the live dev:server calling reclaim). */
  excludePids?: number[];
  /** When true, skip marker-based sweeps — only stop listeners on `ports`. */
  listenersOnly?: boolean;
};

const normalizeExcludePids = (excludePids: number[] | undefined): number[] => {
  if (!excludePids?.length) {
    return [];
  }
  return [...new Set(excludePids.filter((pid) => Number.isFinite(pid) && pid > 0))];
};

const stopWindowsProcesses = (ports: number[], options: StopOperatorDevProcessesOptions = {}): void => {
  const markerPattern = toPowershellRegexAlternation(SERVER_COMMAND_MARKERS);
  const orphanPattern = toPowershellRegexAlternation(ORPHAN_TYPECHECK_MARKERS);
  const scriptPath = path.join(os.tmpdir(), `appendo-restart-kill-${process.pid}.ps1`);
  const portLiteral = ports.join(', ');
  const excludeLiteral = normalizeExcludePids(options.excludePids).join(', ');
  const listenersOnly = options.listenersOnly === true;

  const script = [
    `$ErrorActionPreference = 'SilentlyContinue'`,
    `$ports = [int[]]@(${portLiteral})`,
    `$portSet = [System.Collections.Generic.HashSet[int]]::new($ports)`,
    `$exclude = [System.Collections.Generic.HashSet[int]]::new([int[]]@(${excludeLiteral.length > 0 ? excludeLiteral : ''}))`,
    ...(listenersOnly
      ? []
      : [
        `$pattern = '${markerPattern}'`,
        `$orphanPattern = '${orphanPattern}'`,
        `$names = @('node.exe', 'tsx.exe')`,
        `foreach ($name in $names) {`,
        `  Get-CimInstance Win32_Process -Filter "Name = '$name'" |`,
        `    Where-Object {`,
        `      $_.CommandLine -and (`,
        `        ($_.CommandLine -match $pattern) -or ($_.CommandLine -match $orphanPattern)`,
        `      ) -and (-not $exclude.Contains([int]$_.ProcessId))`,
        `    } |`,
        `    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`,
        `}`,
      ]),
    `Get-NetTCPConnection -State Listen |`,
    `  Where-Object { $portSet.Contains([int]$_.LocalPort) } |`,
    `  Select-Object -ExpandProperty OwningProcess -Unique |`,
    `  Where-Object { -not $exclude.Contains([int]$_) } |`,
    `  ForEach-Object { Stop-Process -Id $_ -Force }`,
    ``,
  ].join('\r\n');

  try {
    fs.writeFileSync(scriptPath, script, 'utf8');
    execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`, {
      stdio: 'ignore',
      windowsHide: true,
    });
  } catch {
    // Nothing to stop, or transient WMI/netstat failure — caller may retry.
  } finally {
    try {
      fs.unlinkSync(scriptPath);
    } catch {
      // temp cleanup best-effort
    }
  }
};

const killPid = (pid: number): void => {
  if (!Number.isFinite(pid) || pid <= 0) {
    return;
  }

  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // Process may already be gone.
  }
};

const stopUnixProcesses = (ports: number[], options: StopOperatorDevProcessesOptions = {}): void => {
  const exclude = new Set(normalizeExcludePids(options.excludePids));

  if (!options.listenersOnly) {
    for (const marker of [...SERVER_COMMAND_MARKERS, ...ORPHAN_TYPECHECK_MARKERS]) {
      try {
        execSync(`pkill -f "${marker}"`, { stdio: 'ignore' });
      } catch {
        // Nothing to stop.
      }
    }
  }

  for (const port of ports) {
    try {
      const output = execSync(`lsof -ti tcp:${port} -sTCP:LISTEN`, { encoding: 'utf8' }).trim();
      if (!output) {
        continue;
      }
      for (const pidText of output.split('\n')) {
        const pid = Number(pidText.trim());
        if (exclude.has(pid)) {
          continue;
        }
        killPid(pid);
      }
    } catch {
      // No listeners on this port.
    }
  }
};

/**
 * Stop AppEndO dev-line processes listening on the given ports and matching server/vite/tsc markers.
 * Shared by `npm run dev` restart and dev-server recovery when a prior line left orphans.
 */
export const stopOperatorDevProcesses = (
  ports: number[],
  options: StopOperatorDevProcessesOptions = {},
): void => {
  if (ports.length === 0) {
    return;
  }
  if (process.platform === 'win32') {
    stopWindowsProcesses(ports, options);
    return;
  }
  stopUnixProcesses(ports, options);
};