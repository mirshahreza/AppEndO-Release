import fs from 'node:fs';
import path from 'node:path';
import type { ReleaseCutVersionsFile } from './versionManifest';
import type { SemverBump } from './semver';

export type ReleaseCutPhaseId = 'P0' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'P7' | 'P8' | 'P9';

export type ReleaseCutCheckpoint = {
  runId: string;
  startedAt: string;
  gitSha: string;
  dryRun: boolean;
  bump: SemverBump;
  publishPackageIds: string[];
  skipOss: boolean;
  fastMode: boolean;
  /** When true, P9 runs clone:provision for deploy-line databases (structure only, no ETL). */
  syncCloneSchemas?: boolean;
  /** Package ids rebuilt in P4. Empty means reuse zips already on disk. */
  buildPackageIds?: string[];
  /** When true, P8 runs the AppEndO-Release export once. */
  withRelease?: boolean;
  /** When true, P6 runs Vite even if UI inputs are unchanged. */
  forceUiBuild?: boolean;
  completedPhases: ReleaseCutPhaseId[];
  versions?: ReleaseCutVersionsFile;
  tagName?: string;
  releaseCommitSha?: string;
  failedPhase?: ReleaseCutPhaseId;
  lastError?: string;
};

export function releaseCutRunRoot(repoRoot: string, runId: string): string {
  const legacy = path.join(repoRoot, 'dist', 'release-cut', runId);
  if (fs.existsSync(path.join(legacy, 'checkpoint.json'))) {
    return legacy;
  }
  return path.join(repoRoot, '.release-cut-runs', runId);
}

export function checkpointPath(runRoot: string): string {
  return path.join(runRoot, 'checkpoint.json');
}

export function writeCheckpoint(runRoot: string, checkpoint: ReleaseCutCheckpoint): void {
  fs.mkdirSync(runRoot, { recursive: true });
  fs.writeFileSync(checkpointPath(runRoot), `${JSON.stringify(checkpoint, null, 2)}\n`, 'utf8');
}

export function readCheckpoint(runRoot: string): ReleaseCutCheckpoint {
  const raw = fs.readFileSync(checkpointPath(runRoot), 'utf8');
  return JSON.parse(raw) as ReleaseCutCheckpoint;
}

export function appendReportLine(runRoot: string, line: string): void {
  const reportPath = path.join(runRoot, 'REPORT.md');
  fs.mkdirSync(runRoot, { recursive: true });
  if (!fs.existsSync(reportPath)) {
    fs.writeFileSync(reportPath, `# Release cut report\n\n`, 'utf8');
  }
  fs.appendFileSync(reportPath, `${line}\n`, 'utf8');
}
