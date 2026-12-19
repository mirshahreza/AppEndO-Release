import type { GithubIssueChangeSet } from '../../../shared/api/contracts/ai/agentTypes';
import { checkPlanIssue } from '../../../shared/lib/endo/planIssue';
import { getGitSettings } from '../../db/gitSettingsStore';
import { SETTINGS_PATH } from '../../config/settingsFile';
import {
  GITHUB_API_BASE,
  GITHUB_API_VERSION,
  resolveGithubApiToken,
  resolveGithubOwnerRepo,
} from './githubApiAuth';

/**
 * Plan mode writes — EndO plans are GitHub issues (AGENTS.md rule 16). Platform core only;
 * does not require the Git workspace optional package to be installed.
 */

type GithubIssueResponse = {
  id: number;
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: string;
};

export type GithubIssueBeforeSnapshot =
  | { operation: 'create'; number: number }
  | { operation: 'update'; number: number; title: string; body: string };

type GithubRepoAccess = { owner: string; repo: string; token: string };

const resolveRepoAccess = async (): Promise<GithubRepoAccess> => {
  const token = await resolveGithubApiToken();
  if (!token) {
    throw new Error('GitHub token is not configured. Sign in with GitHub or set GITHUB_TOKEN.');
  }
  const { owner, repo } = await resolveGithubOwnerRepo(getGitSettings(SETTINGS_PATH));
  if (!owner || !repo) {
    throw new Error('GitHub owner and repository could not be resolved.');
  }
  return { owner, repo, token };
};

const githubRequest = async <T>(
  access: GithubRepoAccess,
  method: 'GET' | 'POST' | 'PATCH',
  pathSuffix: string,
  body?: Record<string, unknown>,
): Promise<T> => {
  const response = await fetch(`${GITHUB_API_BASE}/repos/${access.owner}/${access.repo}${pathSuffix}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${access.token}`,
      'X-GitHub-Api-Version': GITHUB_API_VERSION,
      'User-Agent': 'AppEndO-EndO-Plan',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`GitHub ${method} ${pathSuffix} failed (${response.status}): ${text.slice(0, 200)}`);
  }
  return response.json() as Promise<T>;
};

/** Creates or updates the plan issue. Returns the issue URL and what rollback needs. */
export const applyGithubIssueChangeSet = async (
  changeSet: GithubIssueChangeSet,
): Promise<{ number: number; url: string; before: GithubIssueBeforeSnapshot }> => {
  const check = checkPlanIssue({
    issueNumber: changeSet.issueNumber,
    title: changeSet.issueTitle,
    body: changeSet.body,
    labels: changeSet.labels,
    parentIssueNumber: changeSet.parentIssueNumber,
  });
  if (check.ok === false) {
    throw new Error(check.error);
  }

  const access = await resolveRepoAccess();

  if (changeSet.issueNumber !== undefined) {
    const current = await githubRequest<GithubIssueResponse>(access, 'GET', `/issues/${changeSet.issueNumber}`);
    const updated = await githubRequest<GithubIssueResponse>(access, 'PATCH', `/issues/${changeSet.issueNumber}`, {
      title: check.title,
      body: check.body,
    });
    if (check.labels.length > 0) {
      await githubRequest(access, 'POST', `/issues/${changeSet.issueNumber}/labels`, { labels: check.labels });
    }
    return {
      number: updated.number,
      url: updated.html_url,
      before: { operation: 'update', number: current.number, title: current.title, body: current.body ?? '' },
    };
  }

  const created = await githubRequest<GithubIssueResponse>(access, 'POST', '/issues', {
    title: check.title,
    body: check.body,
    labels: check.labels,
  });
  if (changeSet.parentIssueNumber !== undefined) {
    await githubRequest(access, 'POST', `/issues/${changeSet.parentIssueNumber}/sub_issues`, {
      sub_issue_id: created.id,
    });
  }
  return {
    number: created.number,
    url: created.html_url,
    before: { operation: 'create', number: created.number },
  };
};

/** Undo — a created issue is closed as not planned; an updated one gets its old title and body back. */
export const rollbackGithubIssueSnapshot = async (before: GithubIssueBeforeSnapshot): Promise<void> => {
  const access = await resolveRepoAccess();
  if (before.operation === 'create') {
    await githubRequest(access, 'PATCH', `/issues/${before.number}`, { state: 'closed', state_reason: 'not_planned' });
    return;
  }
  await githubRequest(access, 'PATCH', `/issues/${before.number}`, { title: before.title, body: before.body });
};

/** Plan issue body for the system prompt; null when GitHub is not reachable. */
export const fetchPlanIssue = async (
  issueNumber: number,
): Promise<{ number: number; title: string; body: string } | null> => {
  try {
    const access = await resolveRepoAccess();
    const issue = await githubRequest<GithubIssueResponse>(access, 'GET', `/issues/${issueNumber}`);
    return { number: issue.number, title: issue.title, body: issue.body ?? '' };
  } catch {
    return null;
  }
};