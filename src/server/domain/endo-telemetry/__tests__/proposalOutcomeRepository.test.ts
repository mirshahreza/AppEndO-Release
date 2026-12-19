import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  configureProposalOutcomeSequelizeForTests,
  ensureProposalOutcomeTables,
  getProposalOutcomeModel,
} from '../proposalOutcomeSequelizeModel';
import { insertProposalOutcome, summarizeProposalOutcomes } from '../proposalOutcomeRepository';

let sequelize: Sequelize;

beforeEach(async () => {
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureProposalOutcomeSequelizeForTests(sequelize);
  await ensureProposalOutcomeTables(sequelize);
});

afterEach(async () => {
  configureProposalOutcomeSequelizeForTests(null);
  await sequelize.close();
});

describe('proposalOutcomeRepository', () => {
  it('stores outcomes with reason tags and summarizes them', async () => {
    await insertProposalOutcome({ outcome: 'accepted', changeSetCount: 2, proposalId: 'p1', applyId: 10, userId: 1 });
    await insertProposalOutcome({ outcome: 'accepted', changeSetCount: 1, proposalId: 'p2', applyId: 11, userId: 1 });
    await insertProposalOutcome({
      outcome: 'rejected_full',
      changeSetCount: 1,
      applyId: 11,
      reasonTag: 'incorrect_result',
      note: '  Wrong totals  ',
      userId: 1,
    });
    await insertProposalOutcome({ outcome: 'rejected_zone', changeSetCount: 2, applyId: 10, userId: 1 });
    await insertProposalOutcome({
      outcome: 'dismissed_pre_apply',
      changeSetCount: 3,
      proposalId: 'p3',
      reasonTag: 'incorrect_result',
      userId: 2,
    });

    const summary = await summarizeProposalOutcomes(7);

    expect(summary.total).toBe(5);
    expect(summary.accepted).toBe(2);
    expect(summary.rejected).toBe(2);
    expect(summary.dismissedPreApply).toBe(1);
    expect(summary.acceptanceRate).toBe(0.5);
    expect(summary.daily).toHaveLength(7);
    expect(summary.daily.at(-1)).toMatchObject({ accepted: 2, rejected: 2, dismissedPreApply: 1 });
    expect(summary.reasons).toEqual([
      { reasonTag: 'incorrect_result', count: 2 },
      { reasonTag: null, count: 1 },
    ]);
    expect(summary.recentRejections).toHaveLength(3);
    const full = summary.recentRejections.find((item) => item.outcome === 'rejected_full');
    expect(full).toMatchObject({ applyId: 11, reasonTag: 'incorrect_result', note: 'Wrong totals', createdBy: 1 });
  });

  it('never stores a reason on an accepted outcome', async () => {
    await insertProposalOutcome({ outcome: 'accepted', changeSetCount: 1, reasonTag: 'other', note: 'x' });
    const row = await getProposalOutcomeModel(sequelize).findOne({ raw: true });
    expect(row?.reasonTag).toBeNull();
    expect(row?.note).toBeNull();
  });

  it('leaves rows older than the window out of the summary', async () => {
    await insertProposalOutcome({ outcome: 'accepted', changeSetCount: 1 });
    await getProposalOutcomeModel(sequelize).update(
      { createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) },
      { where: {} },
    );
    await insertProposalOutcome({ outcome: 'rejected_full', changeSetCount: 1, reasonTag: 'wrong_approach' });

    const summary = await summarizeProposalOutcomes(30);
    expect(summary.accepted).toBe(0);
    expect(summary.rejected).toBe(1);
    expect(summary.acceptanceRate).toBe(0);
  });

  it('returns an empty summary with a null acceptance rate', async () => {
    const summary = await summarizeProposalOutcomes(30);
    expect(summary.total).toBe(0);
    expect(summary.acceptanceRate).toBeNull();
    expect(summary.daily).toHaveLength(30);
    expect(summary.reasons).toEqual([]);
  });
});
