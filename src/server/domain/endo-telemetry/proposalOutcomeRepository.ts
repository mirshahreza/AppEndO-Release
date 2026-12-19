import { Op } from 'sequelize';
import {
  isProposalRejectReasonTag,
  PROPOSAL_REJECT_NOTE_MAX_CHARS,
  type ProposalOutcomeDailyCount,
  type ProposalOutcomeKind,
  type ProposalOutcomeReasonCount,
  type ProposalOutcomeRecentRejection,
  type ProposalOutcomeSummary,
  type ProposalRejectReasonTag,
} from '../../../shared/api/contracts/ai/proposalOutcomeTypes';
import { getProposalOutcomeModel, type ProposalOutcomeRow } from './proposalOutcomeSequelizeModel';

export type RecordProposalOutcomeInput = {
  outcome: ProposalOutcomeKind;
  changeSetCount: number;
  proposalId?: string;
  applyId?: number;
  sessionId?: number;
  reasonTag?: ProposalRejectReasonTag;
  note?: string;
  userId?: number;
};

const RECENT_REJECTIONS_LIMIT = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const toNumberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const toUtcDay = (value: Date): string => value.toISOString().slice(0, 10);

const startOfUtcDay = (value: Date): Date => new Date(Date.UTC(
  value.getUTCFullYear(),
  value.getUTCMonth(),
  value.getUTCDate(),
));

const isRejection = (outcome: string): boolean => outcome === 'rejected_full' || outcome === 'rejected_zone';

export async function insertProposalOutcome(input: RecordProposalOutcomeInput): Promise<number> {
  const note = input.note?.trim().slice(0, PROPOSAL_REJECT_NOTE_MAX_CHARS) || null;
  const row = await getProposalOutcomeModel().create({
    outcome: input.outcome,
    reasonTag: input.outcome === 'accepted' ? null : (input.reasonTag ?? null),
    note: input.outcome === 'accepted' ? null : note,
    proposalId: input.proposalId?.trim().slice(0, 128) || null,
    applyId: input.applyId ?? null,
    sessionId: input.sessionId ?? null,
    changeSetCount: Math.max(0, Math.floor(input.changeSetCount)),
    createdAt: new Date(),
    createdBy: input.userId ?? null,
  });
  return Number(row.id);
}

/** Totals, a per-day series, reject reasons and the latest rejections for the last `days` days. */
export async function summarizeProposalOutcomes(days: number, now = new Date()): Promise<ProposalOutcomeSummary> {
  const since = new Date(startOfUtcDay(now).getTime() - (days - 1) * DAY_MS);
  const rows = (await getProposalOutcomeModel().findAll({
    where: { createdAt: { [Op.gte]: since } },
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    raw: true,
  })) as unknown as ProposalOutcomeRow[];

  const dailyByDay = new Map<string, ProposalOutcomeDailyCount>();
  for (let offset = 0; offset < days; offset += 1) {
    const day = toUtcDay(new Date(since.getTime() + offset * DAY_MS));
    dailyByDay.set(day, { day, accepted: 0, rejected: 0, dismissedPreApply: 0 });
  }

  const reasonCounts = new Map<ProposalRejectReasonTag | null, number>();
  const recentRejections: ProposalOutcomeRecentRejection[] = [];
  let accepted = 0;
  let rejected = 0;
  let dismissedPreApply = 0;

  for (const row of rows) {
    const createdAt = new Date(row.createdAt);
    const bucket = dailyByDay.get(toUtcDay(createdAt));
    const reasonTag = isProposalRejectReasonTag(row.reasonTag) ? row.reasonTag : null;

    if (row.outcome === 'accepted') {
      accepted += 1;
      if (bucket) bucket.accepted += 1;
      continue;
    }
    if (isRejection(row.outcome)) {
      rejected += 1;
      if (bucket) bucket.rejected += 1;
    } else if (row.outcome === 'dismissed_pre_apply') {
      dismissedPreApply += 1;
      if (bucket) bucket.dismissedPreApply += 1;
    } else {
      continue;
    }

    reasonCounts.set(reasonTag, (reasonCounts.get(reasonTag) ?? 0) + 1);
    if (recentRejections.length < RECENT_REJECTIONS_LIMIT) {
      recentRejections.push({
        id: Number(row.id),
        outcome: row.outcome as ProposalOutcomeRecentRejection['outcome'],
        reasonTag,
        note: row.note,
        proposalId: row.proposalId,
        applyId: toNumberOrNull(row.applyId),
        sessionId: toNumberOrNull(row.sessionId),
        changeSetCount: Number(row.changeSetCount) || 0,
        createdAt: createdAt.toISOString(),
        createdBy: toNumberOrNull(row.createdBy),
      });
    }
  }

  const reasons: ProposalOutcomeReasonCount[] = [...reasonCounts.entries()]
    .map(([reasonTag, count]) => ({ reasonTag, count }))
    .sort((left, right) => right.count - left.count);
  const decided = accepted + rejected;

  return {
    days,
    since: since.toISOString(),
    total: accepted + rejected + dismissedPreApply,
    accepted,
    rejected,
    dismissedPreApply,
    acceptanceRate: decided > 0 ? accepted / decided : null,
    daily: [...dailyByDay.values()],
    reasons,
    recentRejections,
  };
}
