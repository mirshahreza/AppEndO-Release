// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
  useCulture: () => ({ t: (key: string) => key, locale: 'fa-IR', calendar: 'jalali' }),
}));

import { GrantProposalCard } from '../GrantProposalCard';

/** #243 — the card shows all that would be allowed, and only the user's click starts it. */

const proposal = {
  proposalId: 'p',
  title: 'Weekly orders',
  instructions: 'Read the orders, then write to Sara.',
  days: 7,
  operations: [
    { operationId: 'demo.list', titleKey: 'demo.list.title', risk: 'read' as const },
    { operationId: 'demo.delete', titleKey: 'demo.delete.title', risk: 'write' as const },
    { operationId: 'demo.send', titleKey: 'demo.send.title', risk: 'write' as const, preApproval: { fixed: { toUser: 'sara', amount: 5 }, free: { text: 200 } } },
  ],
};

afterEach(cleanup);

describe('GrantProposalCard', () => {
  it('shows the job, each operation with its mode, and the fixed values', () => {
    render(<GrantProposalCard proposal={proposal} onStart={vi.fn()} />);
    const card = screen.getByTestId('grant-proposal-card').textContent ?? '';
    expect(card).toContain(proposal.instructions);
    const rows = screen.getAllByTestId('grant-operation').map((row) => row.textContent ?? '');
    expect(rows[0]).toContain('endo.grants.mode.read');
    expect(rows[1]).toContain('endo.grants.mode.ask');
    expect(rows[2]).toContain('endo.grants.mode.preApproved');
    expect(rows[2]).toContain('To user: sara');
    expect(rows[2]).toContain('Amount: 5');
    expect(rows[2]).toContain('Text: endo.grants.freeText');
  });

  it('starts once on the click, and can be tried again after a failure', async () => {
    const onStart = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue(undefined);
    render(<GrantProposalCard proposal={proposal} onStart={onStart} />);
    expect(onStart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('endo.grants.card.start'));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    fireEvent.click(screen.getByText('endo.grants.card.start'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('endo.grants.card.started'));
    expect(screen.queryByText('endo.grants.card.start')).toBeNull();
    expect(onStart).toHaveBeenCalledTimes(2);
  });

  it('#203 — shows when it runs, in the user\'s calendar and the schedule\'s time zone', async () => {
    const schedule = { kind: 'cron' as const, cron: '0 9 * * *', timeZone: 'Asia/Tehran' };
    render(<GrantProposalCard proposal={{ ...proposal, schedule, nextRuns: ['2026-03-21T05:30:00.000Z'] }} onStart={vi.fn().mockResolvedValue(undefined)} />);
    const text = screen.getByTestId('grant-proposal-schedule').textContent ?? '';
    expect(text).toContain('endo.schedule.cron');
    expect(text).toContain('فروردین');
    expect(text).toMatch(/۹:۰۰|۰۹:۰۰/);
    fireEvent.click(screen.getByText('endo.schedule.save'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('endo.schedule.saved'));
  });

  it('starts nothing when the user says not now', () => {
    const onStart = vi.fn();
    render(<GrantProposalCard proposal={proposal} onStart={onStart} />);
    fireEvent.click(screen.getByText('endo.grants.card.dismiss'));
    expect(screen.getByRole('status').textContent).toBe('endo.grants.card.dismissed');
    expect(onStart).not.toHaveBeenCalled();
  });
});
