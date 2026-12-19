import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GithubIssueChangeSet } from '@/shared/api/contracts/ai/agentTypes';

vi.mock('../githubApiAuth', () => ({
  GITHUB_API_BASE: 'https://api.github.com',
  GITHUB_API_VERSION: '2022-11-28',
  resolveGithubApiToken: vi.fn(async () => 'test-token'),
  resolveGithubOwnerRepo: vi.fn(async () => ({ owner: 'org', repo: 'repo' })),
}));

vi.mock('@/server/db/gitSettingsStore', () => ({
  getGitSettings: vi.fn(() => ({})),
}));

vi.mock('@/server/config/settingsFile', () => ({
  SETTINGS_PATH: 'settings.json',
}));

import { applyGithubIssueChangeSet, fetchPlanIssue, rollbackGithubIssueSnapshot } from '../githubIssues';
import { resolveGithubApiToken } from '../githubApiAuth';

type FetchCall = { url: string; method: string; body?: Record<string, unknown> };

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const recordFetch = (responses: Array<Response>): FetchCall[] => {
  const calls: FetchCall[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined,
    });
    const next = responses.shift();
    if (!next) throw new Error('unexpected fetch');
    return next;
  }));
  return calls;
};

const newIssue = (overrides: Partial<GithubIssueChangeSet> = {}): GithubIssueChangeSet => ({
  id: 'cs-1',
  kind: 'github_issue',
  title: 'New issue',
  issueTitle: 'Loans register',
  body: '## Goal\nTrack loans.',
  labels: ['type:task', 'area:package'],
  ...overrides,
});

describe('githubIssues (Plan mode writes)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a labelled issue with the [EndO] prefix and attaches it to the epic', async () => {
    const calls = recordFetch([
      jsonResponse({ id: 9001, number: 512, title: '[EndO] Loans register', body: '', html_url: 'https://github.com/org/repo/issues/512', state: 'open' }, 201),
      jsonResponse({}, 201),
    ]);

    const result = await applyGithubIssueChangeSet(newIssue({ parentIssueNumber: 427 }));

    expect(result).toEqual({
      number: 512,
      url: 'https://github.com/org/repo/issues/512',
      before: { operation: 'create', number: 512 },
    });
    expect(calls[0]).toMatchObject({
      url: 'https://api.github.com/repos/org/repo/issues',
      method: 'POST',
      body: { title: '[EndO] Loans register', body: '## Goal\nTrack loans.', labels: ['type:task', 'area:package'] },
    });
    expect(calls[1]).toMatchObject({
      url: 'https://api.github.com/repos/org/repo/issues/427/sub_issues',
      method: 'POST',
      body: { sub_issue_id: 9001 },
    });
  });

  it('rewrites an existing issue and keeps its old title and body for rollback', async () => {
    const calls = recordFetch([
      jsonResponse({ id: 1, number: 300, title: 'Old', body: 'old body', html_url: 'u', state: 'open' }),
      jsonResponse({ id: 1, number: 300, title: '[EndO] Loans register', body: 'new', html_url: 'https://github.com/org/repo/issues/300', state: 'open' }),
      jsonResponse([]),
    ]);

    const result = await applyGithubIssueChangeSet(newIssue({ issueNumber: 300, labels: ['status:active'] }));

    expect(result.before).toEqual({ operation: 'update', number: 300, title: 'Old', body: 'old body' });
    expect(calls.map((call) => `${call.method} ${call.url.replace('https://api.github.com/repos/org/repo', '')}`)).toEqual([
      'GET /issues/300',
      'PATCH /issues/300',
      'POST /issues/300/labels',
    ]);
  });

  it('rollback closes a created issue as not planned and restores an updated one', async () => {
    const calls = recordFetch([jsonResponse({}), jsonResponse({})]);
    await rollbackGithubIssueSnapshot({ operation: 'create', number: 512 });
    await rollbackGithubIssueSnapshot({ operation: 'update', number: 300, title: 'Old', body: 'old body' });
    expect(calls[0]).toMatchObject({ method: 'PATCH', body: { state: 'closed', state_reason: 'not_planned' } });
    expect(calls[1]).toMatchObject({ method: 'PATCH', body: { title: 'Old', body: 'old body' } });
  });

  it('refuses invalid issues before calling GitHub, and fails clearly without a token', async () => {
    const calls = recordFetch([]);
    await expect(applyGithubIssueChangeSet(newIssue({ labels: ['area:core'] }))).rejects.toThrow('type:*');
    expect(calls).toHaveLength(0);

    vi.mocked(resolveGithubApiToken).mockResolvedValueOnce(null);
    await expect(applyGithubIssueChangeSet(newIssue())).rejects.toThrow('GitHub token is not configured');
  });

  it('fetchPlanIssue returns the issue, or null when GitHub is unreachable', async () => {
    recordFetch([
      jsonResponse({ id: 1, number: 7, title: 'Plan', body: 'Body', html_url: 'u', state: 'open' }),
      jsonResponse({ message: 'Not Found' }, 404),
    ]);
    await expect(fetchPlanIssue(7)).resolves.toEqual({ number: 7, title: 'Plan', body: 'Body' });
    await expect(fetchPlanIssue(8)).resolves.toBeNull();
  });
});