import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { assertGitRepository, runGit } from '../../../core/ai/tools/native/git/gitRunner';
import { DEFAULT_GIT_REMOTE_NAME } from '../../../shared/api/contracts/git/constants';
import type { GitSettings } from '../../../shared/api/contracts/git/types';
import { parseGitRemoteOwnerRepo } from '../../../shared/api/contracts/git/validators';
import { resolveGitToken } from './gitAuthTokens';
import { readGitCredentials } from './gitCredentialStore';

const execFileAsync = promisify(execFile);

export const GITHUB_API_BASE = 'https://api.github.com';
export const GITHUB_API_VERSION = '2022-11-28';

const readGitRemoteOriginUrl = async (): Promise<string> => {
  const result = await runGit(['config', '--get', `remote.${DEFAULT_GIT_REMOTE_NAME}.url`]);
  if (!result.ok) {
    return '';
  }
  return result.stdout.trim();
};

export const resolveGithubOwnerRepo = async (settings: GitSettings): Promise<{ owner?: string; repo?: string }> => {
  const owner = settings.pr?.owner?.trim();
  const repo = settings.pr?.repo?.trim();
  if (owner && repo) {
    return { owner, repo };
  }

  const remoteUrl = await readGitRemoteOriginUrl();
  return parseGitRemoteOwnerRepo(remoteUrl);
};

const readGithubTokenFromCredentialHelper = async (): Promise<string | null> => {
  const repoCheck = assertGitRepository();
  if (repoCheck.ok === false) {
    return null;
  }

  try {
    const input = 'protocol=https\nhost=github.com\n\n';
    const { stdout } = await execFileAsync('git', ['credential', 'fill'], {
      cwd: repoCheck.repoRoot,
      input,
      encoding: 'utf8',
      timeout: 5_000,
    } as import('node:child_process').ExecFileOptions);
    const stdoutText = typeof stdout === 'string' ? stdout : stdout.toString('utf8');
    const passwordMatch = stdoutText.match(/^password=(.+)$/m); // appendo-secret-scan: allow
    const token = passwordMatch?.[1]?.trim();
    return token || null;
  } catch {
    return null;
  }
};

export const resolveGithubApiToken = async (): Promise<string | null> => {
  const auth = await readGitCredentials();
  if (auth.kind === 'https_pat') {
    const token = resolveGitToken(auth);
    if (token) {
      return token;
    }
  }

  const envToken = String(process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? '').trim();
  if (envToken) {
    return envToken;
  }

  return readGithubTokenFromCredentialHelper();
};