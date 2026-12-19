import type { ToolExecutionContext } from '../../agent/types';
import type { NativeToolDefinition } from '../ToolRegistry';
import { createDraftId, putAgentDraft, type GithubIssueDraft } from './agentDraftStore';
import { checkPlanIssue } from '../../../../shared/lib/endo/planIssue';

export const DRAFT_GITHUB_ISSUE_TOOL_NAME = 'draft_github_issue';

const parseIssueNumber = (value: unknown): number | undefined | 'invalid' => {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/^#/, '').trim());
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 'invalid';
};

const parseLabels = (value: unknown): string[] | 'invalid' => {
  if (value === undefined || value === null || value === '') return [];
  let raw: unknown = value;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (text.startsWith('[')) {
      try {
        raw = JSON.parse(text) as unknown;
      } catch {
        return 'invalid';
      }
    } else {
      raw = text.split(',');
    }
  }
  if (!Array.isArray(raw)) return 'invalid';
  return raw.map((entry) => String(entry ?? '').trim()).filter(Boolean);
};

/** Plan mode — drafts a GitHub issue; the user confirms before it is created or updated. */
export const executeDraftGithubIssue = async (args: Record<string, unknown>, context?: ToolExecutionContext) => {
  if (context && context.mode !== 'plan') {
    return {
      ok: false as const,
      summary: 'draft_github_issue is only available in Plan mode.',
      error: 'tool_not_permitted',
    };
  }

  const issueNumber = parseIssueNumber(args.issueNumber);
  const parentIssueNumber = parseIssueNumber(args.parentIssueNumber);
  if (issueNumber === 'invalid' || parentIssueNumber === 'invalid') {
    return { ok: false as const, summary: 'Issue numbers must be positive integers.', error: 'invalid_issue_number' };
  }
  const labels = parseLabels(args.labels);
  if (labels === 'invalid') {
    return { ok: false as const, summary: 'labels must be a JSON array or a comma-separated list.', error: 'invalid_labels' };
  }

  const check = checkPlanIssue({
    issueNumber,
    title: typeof args.title === 'string' ? args.title : '',
    body: typeof args.body === 'string' ? args.body : '',
    labels,
    parentIssueNumber,
  });
  if (check.ok === false) {
    return { ok: false as const, summary: check.error, error: 'invalid_issue' };
  }

  const draft: GithubIssueDraft = {
    kind: 'github_issue',
    id: createDraftId(),
    issueNumber,
    title: check.title,
    body: check.body,
    labels: check.labels,
    parentIssueNumber,
  };
  putAgentDraft(draft);

  const target = issueNumber !== undefined ? `update of issue #${issueNumber}` : 'new issue';
  return {
    ok: true as const,
    summary: `Drafted ${target}: ${check.title} (the user confirms before it reaches GitHub).`,
    data: {
      draftId: draft.id,
      issueNumber: draft.issueNumber,
      title: draft.title,
      labels: draft.labels,
      parentIssueNumber: draft.parentIssueNumber,
    },
    artifacts: [{ kind: 'draft' as const, id: draft.id, label: `issue: ${check.title.slice(0, 48)}` }],
  };
};

export const draftGithubIssueTool: NativeToolDefinition = {
  name: DRAFT_GITHUB_ISSUE_TOOL_NAME,
  description: [
    'Plan mode only. Drafts the plan as a GitHub issue (plans live in issues, never in files).',
    'Without issueNumber a new issue is created; with issueNumber that issue\'s title and body are replaced (send the full body).',
    'A new issue needs one type:* label (type:task, type:epic, type:decision or type:idea) plus area:* and, for packages, pkg:*.',
    'Use parentIssueNumber to file a new issue as a sub-issue of an epic. The user confirms before anything reaches GitHub.',
  ].join(' '),
  group: 'draft',
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Issue title in plain English, no plan numbers (p-NN). [EndO] is prefixed automatically.' },
      body: {
        type: 'string',
        description: 'Markdown body: goal, decisions, open questions, a task checklist, acceptance notes.',
      },
      labels: {
        type: 'string',
        description: 'JSON array of labels, e.g. ["type:task","area:core","status:design-only"]. Allowed: type:*, area:*, pkg:*, status:*, release:*, owner, P0, P1, P2.',
      },
      issueNumber: { type: 'number', description: 'Existing issue to rewrite (omit to create a new issue).' },
      parentIssueNumber: { type: 'number', description: 'New issue only: the epic to attach it to as a sub-issue.' },
    },
    required: ['title', 'body'],
  },
  execute: (args, context) => executeDraftGithubIssue(args, context),
};
