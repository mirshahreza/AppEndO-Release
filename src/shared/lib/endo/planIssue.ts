/**
 * Plan mode output rules — a plan is a GitHub issue (AGENTS.md rule 16, docs/work-tracking.md).
 * Shared by the draft tool, proposal validation and the apply step so all three agree.
 */

export const PLAN_ISSUE_TITLE_PREFIX = '[EndO]';
export const PLAN_ISSUE_MAX_TITLE_LENGTH = 200;
export const PLAN_ISSUE_MAX_BODY_LENGTH = 60_000;
export const PLAN_ISSUE_MAX_LABELS = 10;

const LABEL_PATTERN = /^(?:(?:type|area|pkg|status|release):[a-z0-9-]+|owner|P[0-2])$/;

export type PlanIssueInput = {
  issueNumber?: number;
  title: string;
  body: string;
  labels?: string[];
  parentIssueNumber?: number;
};

export type PlanIssueCheck =
  | { ok: true; title: string; body: string; labels: string[] }
  | { ok: false; error: string };

/** Adds the opening-agent prefix so the owner can tell EndO issues apart. */
export const withPlanIssueTitlePrefix = (title: string): string => {
  const trimmed = title.trim();
  return trimmed.startsWith(PLAN_ISSUE_TITLE_PREFIX) ? trimmed : `${PLAN_ISSUE_TITLE_PREFIX} ${trimmed}`;
};

export const isPlanIssueLabel = (label: string): boolean => LABEL_PATTERN.test(label);

export const checkPlanIssue = (input: PlanIssueInput): PlanIssueCheck => {
  const rawTitle = input.title.trim();
  if (!rawTitle) {
    return { ok: false, error: 'Issue title is required.' };
  }
  if (/\bp-\d+\b/i.test(rawTitle)) {
    return { ok: false, error: 'Issue titles carry no plan numbers (p-NN).' };
  }
  const title = withPlanIssueTitlePrefix(rawTitle);
  if (title.length > PLAN_ISSUE_MAX_TITLE_LENGTH) {
    return { ok: false, error: `Issue title exceeds ${PLAN_ISSUE_MAX_TITLE_LENGTH} characters.` };
  }

  const body = input.body.trim();
  if (!body) {
    return { ok: false, error: 'Issue body is required.' };
  }
  if (body.length > PLAN_ISSUE_MAX_BODY_LENGTH) {
    return { ok: false, error: `Issue body exceeds ${PLAN_ISSUE_MAX_BODY_LENGTH} characters.` };
  }

  const labels = [...new Set((input.labels ?? []).map((label) => label.trim()).filter(Boolean))];
  if (labels.length > PLAN_ISSUE_MAX_LABELS) {
    return { ok: false, error: `At most ${PLAN_ISSUE_MAX_LABELS} labels are allowed.` };
  }
  const invalid = labels.filter((label) => !isPlanIssueLabel(label));
  if (invalid.length > 0) {
    return {
      ok: false,
      error: `Unknown label(s): ${invalid.join(', ')}. Use type:*, area:*, pkg:*, status:*, release:*, owner, P0, P1 or P2.`,
    };
  }
  if (input.issueNumber === undefined && !labels.some((label) => label.startsWith('type:'))) {
    return { ok: false, error: 'A new issue needs one type:* label (for example type:task or type:epic).' };
  }
  if (input.issueNumber !== undefined && input.parentIssueNumber !== undefined) {
    return { ok: false, error: 'parentIssueNumber applies only when creating a new issue.' };
  }

  return { ok: true, title, body, labels };
};
