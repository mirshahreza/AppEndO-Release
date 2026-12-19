import { afterEach, describe, expect, it } from 'vitest';
import { executeDraftGithubIssue } from '../draftGithubIssue';
import { clearAgentDrafts, listAgentDrafts } from '../agentDraftStore';
import { buildChangeSetsFromDrafts } from '../../../validation/changeSetBuilder';

const plan = { mode: 'plan' as const, allowedGroups: [] };

describe('draft_github_issue (Plan mode writes GitHub issues)', () => {
  afterEach(() => clearAgentDrafts());

  it('drafts a labelled new issue with the [EndO] prefix and builds a github_issue change set', async () => {
    const result = await executeDraftGithubIssue({
      title: 'Loans register',
      body: '## Goal\nTrack loans.',
      labels: '["type:task","area:package","pkg:crm"]',
      parentIssueNumber: 427,
    }, plan);

    expect(result.ok).toBe(true);
    const drafts = listAgentDrafts();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      kind: 'github_issue',
      title: '[EndO] Loans register',
      labels: ['type:task', 'area:package', 'pkg:crm'],
      parentIssueNumber: 427,
    });

    const [changeSet] = buildChangeSetsFromDrafts();
    expect(changeSet).toMatchObject({
      kind: 'github_issue',
      issueTitle: '[EndO] Loans register',
      body: '## Goal\nTrack loans.',
      parentIssueNumber: 427,
    });
  });

  it('accepts comma-separated labels and an issue number to rewrite', async () => {
    const result = await executeDraftGithubIssue({
      title: '[EndO] Loans register',
      body: 'Updated body',
      labels: 'status:design-only, P1',
      issueNumber: '#512',
    }, plan);
    expect(result.ok).toBe(true);
    expect(listAgentDrafts()[0]).toMatchObject({ issueNumber: 512, title: '[EndO] Loans register', labels: ['status:design-only', 'P1'] });
  });

  it('refuses outside Plan mode, unknown labels, a missing type label and p-NN titles', async () => {
    const agent = await executeDraftGithubIssue({ title: 'x', body: 'y', labels: 'type:task' }, { mode: 'agent', allowedGroups: [] });
    expect(agent.ok).toBe(false);
    const unknown = await executeDraftGithubIssue({ title: 'x', body: 'y', labels: 'type:task,urgent' }, plan);
    expect(unknown.ok).toBe(false);
    const untyped = await executeDraftGithubIssue({ title: 'x', body: 'y', labels: 'area:core' }, plan);
    expect(untyped.ok).toBe(false);
    const numbered = await executeDraftGithubIssue({ title: 'p-42 marketplace', body: 'y', labels: 'type:epic' }, plan);
    expect(numbered.ok).toBe(false);
    expect(listAgentDrafts()).toHaveLength(0);
  });
});
