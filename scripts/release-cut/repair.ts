import path from 'node:path';
import { runNpmScript } from './npmRunner';

export type RepairOutcome = 'retry' | 'abort';

export function repairActionForLog(combinedLog: string): RepairOutcome {
  if (combinedLog.includes('ZIP_VERSION_MISMATCH')) return 'retry';
  if (combinedLog.includes('parity') || combinedLog.includes('ui-routes')) return 'retry';
  return 'abort';
}

export function attemptRepairForLog(
  combinedLog: string,
  repoRoot: string,
  logDir: string,
): RepairOutcome {
  const action = repairActionForLog(combinedLog);
  if (action === 'abort') return 'abort';

  if (combinedLog.includes('ZIP_VERSION_MISMATCH')) {
    runNpmScript('private-vertical:pack', { cwd: repoRoot, logPath: path.join(logDir, 'repair-private-vertical-pack.log') });
    return 'retry';
  }

  if (combinedLog.includes('parity') || combinedLog.includes('ui-routes')) {
    runNpmScript('private-vertical:repair-ui-routes', {
      cwd: repoRoot,
      logPath: path.join(logDir, 'repair-private-vertical-routes.log'),
    });
    return 'retry';
  }

  return 'abort';
}
