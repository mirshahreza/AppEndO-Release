import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assertPlatformPackageClean,
  fetchReleaseTags,
  fileSha256,
  materializeReleaseWorktree,
  nextPatchVersion,
  packNpmTarball,
  PLATFORM_TARBALL_REPO,
  platformTarballName,
  platformTarballUrl,
  PUBLIC_EXPORT_DEFAULT_REF,
  stagePlatformAgentKit,
  stagePlatformDb,
  stagePlatformPackage,
  uploadPlatformRelease,
  buildWorktree,
} from '../publishPlatform';
import { gitEnvWithToken, sourceRevision } from '../publicExport';
import { CliError, flagString, repoRoot as findRepoRoot, type Args } from '../util';

export type PublishPlatformDeps = {
  repoRoot?: string;
  env?: NodeJS.ProcessEnv;
  log?: (line: string) => void;
  tags?: string[];
  upload?: typeof uploadPlatformRelease;
};

export async function publishPlatformCommand(args: Args, deps: PublishPlatformDeps = {}): Promise<number> {
  const log = deps.log ?? ((line: string) => console.log(line));
  const repo = flagString(args, 'repo') ?? PLATFORM_TARBALL_REPO;
  const dryRun = args.flags['dry-run'] === true;
  const packOnly = args.flags['pack-only'] === true;
  const tokenEnv = flagString(args, 'token-env') ?? 'GITHUB_TOKEN';
  const env = gitEnvWithToken(deps.env ?? process.env, tokenEnv);
  const tags = deps.tags ?? (packOnly ? [] : await fetchReleaseTags(repo, env[tokenEnv]));
  const version = flagString(args, 'version') ?? (tags.length > 0 ? nextPatchVersion(tags) : '0.0.1');
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new CliError(`Version must look like 1.4.2, not "${version}".`);
  const asset = platformTarballName(version);
  const url = platformTarballUrl(version, repo);
  log(`publish-platform ${repo} v${version}`);
  log(`asset ${asset}`);
  log(`url ${url}`);
  log(`PUBLISH\t${version}\t${asset}`);
  if (dryRun) {
    log('Dry run. Not built and not uploaded.');
    return 0;
  }
  const root = deps.repoRoot ?? findRepoRoot();
  const explicitSource = flagString(args, 'source');
  let sourceDir = explicitSource ? path.resolve(explicitSource) : '';
  let cleanup = (): void => undefined;
  let commitSha = flagString(args, 'release-commit') ?? '';
  if (!explicitSource && !packOnly) {
    const releaseRef = flagString(args, 'release-ref') ?? PUBLIC_EXPORT_DEFAULT_REF;
    const materialized = materializeReleaseWorktree(root, releaseRef, env);
    sourceDir = materialized.dir;
    cleanup = materialized.cleanup;
    commitSha = commitSha || materialized.sha;
    log(`Release source: ${releaseRef} ${materialized.sha}`);
    buildWorktree(sourceDir, env);
  } else if (!sourceDir) {
    sourceDir = root;
    commitSha = commitSha || sourceRevision(sourceDir);
  }
  const stageParent = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-platform-pack-'));
  try {
    const stage = path.join(stageParent, 'package');
    stagePlatformPackage(sourceDir, stage, version);
    const dbSteps = await stagePlatformDb(sourceDir, stage, env);
    const kitFiles = await stagePlatformAgentKit(sourceDir, stage, version);
    assertPlatformPackageClean(stage);
    log(`db: baseline and ${dbSteps.length} platform step(s)`);
    log(`agent kit: ${kitFiles} file(s) and the UI check`);
    const tarball = packNpmTarball(stage, stageParent);
    const named = path.join(stageParent, asset);
    if (path.resolve(tarball) !== path.resolve(named)) fs.copyFileSync(tarball, named);
    const sha256 = fileSha256(named);
    log(`tarball ${named}`);
    log(`sha256 ${sha256}`);
    const out = flagString(args, 'out');
    if (out) {
      fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
      fs.copyFileSync(named, path.resolve(out));
      log(`wrote ${path.resolve(out)}`);
    }
    if (packOnly) {
      log('Packed only. Not uploaded.');
      return 0;
    }
    const token = env[tokenEnv]?.trim();
    if (!token) throw new CliError(`Missing token in ${tokenEnv}.`);
    if (!commitSha) throw new CliError('Release commit is unknown. Pass --release-commit.');
    const upload = deps.upload ?? uploadPlatformRelease;
    const result = await upload({ repo, version, tarball: named, commitSha, token });
    log(result === 'skipped' ? `Release v${version} already has this tarball. Skipped.` : `Uploaded ${asset} to v${version}.`);
    return 0;
  } finally {
    fs.rmSync(stageParent, { recursive: true, force: true });
    cleanup();
  }
}
