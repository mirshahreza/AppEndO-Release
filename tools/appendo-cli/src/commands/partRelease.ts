import fs from 'node:fs';
import path from 'node:path';
import { CliError, type Args } from '../util';

/** Three-part version. Not an approved release number. */
export const THREE_PART_VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

export function assertThreePartVersion(version: string): void {
  if (!THREE_PART_VERSION.test(version.trim())) {
    throw new CliError(`Version must be three parts like 1.4.2, not "${version}".`);
  }
}

export function releaseTagFor(version: string): string {
  assertThreePartVersion(version);
  return `v${version.trim()}`;
}

/** Only the platform releases from here. Each package releases from its own repository (AppEndO-Pkg-*). */
export type ReleasePartId = 'platform';

export type ReleasePartPlan = {
  id: ReleasePartId;
  repo: string;
  devBranch: string;
  stagingDir: string;
  currentVersion: string;
  /** Suggested only. The owner has not approved a version. */
  suggestedVersion: string;
  tag: string;
  checks: readonly string[];
};

function suggestNextPatch(version: string): string {
  assertThreePartVersion(version);
  const [major, minor, patch] = version.split('.').map(Number);
  return `${major}.${minor}.${patch + 1}`;
}

function readVersion(file: string): string {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: string };
  const version = parsed.version?.trim() ?? '';
  assertThreePartVersion(version);
  return version;
}

export function planPartRelease(repoRoot: string, id: ReleasePartId): ReleasePartPlan {
  if (id === 'platform') {
    const currentVersion = readVersion(path.join(repoRoot, 'package.json'));
    const suggestedVersion = suggestNextPatch(currentVersion);
    return {
      id,
      repo: 'mirshahreza/AppEndO-Platform',
      devBranch: 'dev-mohsen',
      stagingDir: '.',
      currentVersion,
      suggestedVersion,
      tag: releaseTagFor(suggestedVersion),
      checks: [
        'npm run ci:local',
        'appendo sync-all --dry-run --main --confirm-main',
        'appendo export-public --dry-run --release-ref origin/main',
        'appendo export-public --push --branch release-from-platform --release-ref origin/main',
        'appendo export-public --push --branch main --confirm-main --release-ref origin/main',
      ],
    };
  }
  throw new CliError(`Unknown release part "${id}". Packages release from their own repositories.`);
}

export type PartReleaseDeps = {
  repoRoot?: string;
  log?: (line: string) => void;
  runCheck?: (command: string) => void;
};

/**
 * Dry run only. Prints the proposed tag and the checks for that one part.
 * Does not create a git tag or a GitHub Release. Suggested versions are not approved.
 */
export function partReleaseCommand(args: Args, deps: PartReleaseDeps = {}): number {
  if (args.flags.publish === true || args.flags.yes === true) {
    throw new CliError('Package and platform versions are not approved. Refusing to publish a GitHub Release.');
  }
  const id = args.positional[0] as ReleasePartId | undefined;
  if (id !== 'platform') {
    throw new CliError('Usage: appendo release-part platform [--run-checks]. Packages release from their own repositories.');
  }
  const repoRoot = deps.repoRoot ?? process.cwd();
  const plan = planPartRelease(repoRoot, id);
  const log = deps.log ?? ((line: string) => console.log(line));
  log(`part: ${plan.id}`);
  log(`repo: ${plan.repo}`);
  log(`dev branch: ${plan.devBranch}`);
  log(`current version: ${plan.currentVersion} (not an approved release)`);
  log(`suggested version: ${plan.suggestedVersion} (not approved)`);
  log(`tag: ${plan.tag} (not created)`);
  log('github release: not created');
  log(`checks for this part only: ${plan.checks.join('; ')}`);
  if (args.flags['run-checks'] === true) {
    const run = deps.runCheck ?? ((command: string) => {
      log(`would run: ${command}`);
    });
    for (const check of plan.checks) run(check);
  }
  return 0;
}
