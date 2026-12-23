// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
  useCulture: () => ({ t: (key: string) => key, locale: 'en-US', calendar: 'gregorian', timezone: 'Asia/Tehran' }),
}));

const { actions, tasks, changeWork, one } = vi.hoisted(() => ({
  actions: [] as unknown[], tasks: [] as unknown[], changeWork: vi.fn(async (_input: unknown) => undefined), one: { runs: [] as unknown[] },
}));
vi.mock('../../../../shared/api/queries/mySchedules', () => ({
  useMySchedulesQuery: () => ({ data: actions, isLoading: false, isError: false }),
  useMyBackgroundTasksQuery: () => ({ data: tasks, isLoading: false, isError: false }),
  useMyScheduleQuery: () => ({ data: one, isLoading: false, isError: false }),
  useChangeMyWorkMutation: () => ({ mutateAsync: changeWork, isPending: false }),
}));

const { renew, revoke, items, answer, requests } = vi.hoisted(() => ({ answer: vi.fn(async (_input: unknown) => undefined), requests: [] as unknown[], renew: vi.fn(async (_id: string) => undefined), revoke: vi.fn(async (_id: string) => undefined), items: [] as unknown[] }));
vi.mock('../../../../shared/api/queries/myGrants', () => ({
  useMyGrantsQuery: () => ({ data: items, isLoading: false, isError: false }),
  useRenewMyGrantMutation: () => ({ mutateAsync: renew, isPending: false }),
  useRevokeMyGrantMutation: () => ({ mutateAsync: revoke, isPending: false }),
  useWorkflowStepRequestsQuery: () => ({ data: requests, isError: false }),
  useAnswerWorkflowStepMutation: () => ({ mutateAsync: answer, isPending: false }),
}));

const { programs, connect, endKey } = vi.hoisted(() => ({
  programs: { items: [] as unknown[], totalCount: 0, mayConnect: false },
  connect: vi.fn(async (_input: unknown) => ({ key: 'apnd_mcp_secret' })),
  endKey: vi.fn(async (_id: string) => undefined),
}));
vi.mock('../../../../shared/api/queries/mcpClients', () => ({
  useMyMcpClientsQuery: () => ({ data: programs, isLoading: false, isError: false }),
  useCreateMyMcpClientMutation: () => ({ mutateAsync: connect, isPending: false }),
  useRevokeMyMcpClientMutation: () => ({ mutateAsync: endKey, isPending: false }),
}));

import { MyGrantsDialog } from '../MyGrantsDialog';

const grant = (id: string, over = {}) => ({
  id, title: id, subjectKind: 'scheduled_action', status: 'active', expiresAt: '2027-01-20T00:00:00.000Z', operations: [{ operationId: 'demo.list', risk: 'read' }], ...over,
});

afterEach(() => { cleanup(); renew.mockClear(); revoke.mockClear(); answer.mockClear(); changeWork.mockReset(); actions.length = 0; tasks.length = 0; one.runs = []; items.length = 0; requests.length = 0; });

// jsdom has no animations; the tab indicator asks for them.
Element.prototype.getAnimations = () => [];

const openPermissions = (): void => {
  render(<MyGrantsDialog open onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('tab', { name: 'endo.work.permissionsTab' }));
};

const run = (over = {}) => ({
  id: 'r1', status: 'completed', reason: null, dueAt: '2026-12-22T05:30:00.000Z', late: false, attempt: 1, result: null, error: null, startedAt: null, finishedAt: null, ...over,
});
const work = (id: string, over = {}) => ({
  id, kind: 'agent', title: id, instructions: '', schedule: { kind: 'cron', cron: '0 9 * * *', timeZone: 'Asia/Tehran' }, status: 'active', statusReason: null, grantId: 'g', nextRunAt: '2026-12-23T05:30:00.000Z', lastRunAt: null, createdAt: '2026-12-01T00:00:00.000Z', lastRun: null, ...over,
});
const named = (row: Element): string[] => [...row.querySelectorAll('button[aria-label]')].map((button) => button.getAttribute('title')!.split('.').pop()!);

describe('MyWorkList', () => {
  it('offers each work only what its state allows, and says why it waits', () => {
    actions.push(work('on'), work('waits', { status: 'paused', statusReason: 'expired', nextRunAt: null }), work('over', { status: 'stopped', nextRunAt: null }));
    render(<MyGrantsDialog open onClose={vi.fn()} />);
    const rows = screen.getAllByTestId('my-work-row');
    expect(rows.map(named)).toEqual([['pause', 'stop', 'delete'], ['resume', 'stop', 'delete'], ['delete']]);
    // The next time is told on the clock of the schedule.
    expect(rows[0]!.textContent).toContain('09:00');
    expect(rows[1]!.textContent).toContain('endo.work.reason.expired');
  });

  it('shows the last results on demand', () => {
    actions.push(work('report', { lastRun: run() }));
    one.runs = [run({ result: '3 orders' }), run({ id: 'r2', status: 'skipped', reason: 'grant_expired' }), run({ id: 'r3', status: 'failed', error: 'No answer' })];
    render(<MyGrantsDialog open onClose={vi.fn()} />);
    expect(screen.queryByTestId('my-work-run')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'endo.work.showResults' }));
    expect(screen.getAllByTestId('my-work-run').map((row) => row.textContent)).toEqual([
      expect.stringContaining('3 orders'), expect.stringContaining('endo.work.reason.expired'), expect.stringContaining('No answer'),
    ]);
  });

  it('pauses at once; ends and deletes only after the user confirms, and says when it failed', async () => {
    actions.push(work('report'));
    render(<MyGrantsDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'endo.work.pauseNamed' }));
    await waitFor(() => expect(changeWork).toHaveBeenCalledWith({ id: 'report', action: 'pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'endo.work.deleteNamed' }));
    expect(changeWork).toHaveBeenCalledTimes(1);
    changeWork.mockRejectedValueOnce(new Error('409'));
    fireEvent.click(screen.getByRole('button', { name: 'endo.work.delete' }));
    expect(await screen.findByText('endo.work.changeFailed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'endo.work.delete' }));
    await waitFor(() => expect(screen.queryByText('endo.work.deleteQuestion')).toBeNull());
    expect(changeWork).toHaveBeenLastCalledWith({ id: 'report', action: 'delete' });
  });

  it('shows one-time tasks; only one still in progress can be stopped', async () => {
    const task = (id: string, over = {}) => ({ id, title: id, status: 'running', startedAt: '2026-12-22T05:30:00.000Z', finishedAt: null, result: null, reason: null, error: null, ...over });
    tasks.push(task('now'), task('before', { status: 'completed', result: 'All read.' }));
    render(<MyGrantsDialog open onClose={vi.fn()} />);
    const rows = screen.getAllByTestId('my-task-row');
    expect(rows.map(named)).toEqual([['stop'], []]);
    expect(rows[1]!.textContent).toContain('All read.');
    fireEvent.click(screen.getByRole('button', { name: 'endo.work.stopNamed' }));
    fireEvent.click(screen.getByRole('button', { name: 'endo.work.stop' }));
    await waitFor(() => expect(changeWork).toHaveBeenCalledWith({ id: 'now', action: 'stopTask' }));
  });
});

describe('MyGrantsDialog', () => {
  it('shows what a workflow asks for and sends the user\'s answer', async () => {
    requests.push({ id: 's1', workflowName: 'orders', title: 'Read orders', instructions: 'Read all orders.', operations: [{ operationId: 'demo.list', risk: 'read' }], days: 30, createdAt: '2026-12-23T00:00:00.000Z' });
    render(<MyGrantsDialog open onClose={vi.fn()} />);
    expect(screen.getByTestId('workflow-step-request').textContent).toContain('Read all orders.');
    fireEvent.click(screen.getByRole('button', { name: 'endo.workflowStep.allow' }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith({ id: 's1', answer: 'allow' }));
    answer.mockRejectedValueOnce(new Error('409'));
    fireEvent.click(screen.getByRole('button', { name: 'endo.workflowStep.refuse' }));
    expect((await screen.findByRole('alert')).textContent).toBe('endo.workflowStep.answerFailed');
  });

  it('lists the permissions; a task that runs once is not renewed and an ended one has no action', () => {
    items.push(grant('weekly'), grant('once', { subjectKind: 'agent_task' }), grant('old', { status: 'revoked' }));
    openPermissions();
    expect(screen.getAllByTestId('my-grant-row').map((row) => row.querySelectorAll('button').length)).toEqual([2, 1, 0]);
  });

  it('says that something changed since the user allowed it', () => {
    items.push(grant('weekly', { hasChanged: true }), grant('other'));
    openPermissions();
    expect(screen.getAllByText('endo.grants.hasChanged')).toHaveLength(1);
  });

  it('renews at once, and ends one only after the user confirms', async () => {
    items.push(grant('weekly'));
    openPermissions();
    fireEvent.click(screen.getByLabelText('endo.grants.renewNamed'));
    await waitFor(() => expect(renew).toHaveBeenCalledWith('weekly'));
    fireEvent.click(screen.getByLabelText('endo.grants.revokeNamed'));
    expect(revoke).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'endo.grants.revoke' }));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('weekly'));
  });
});

describe('MyProgramsList', () => {
  const program = (id: string, over = {}) => ({
    id, name: id, keyHint: 'ab12', access: 'read', status: 'active', expiresAt: '2027-03-20T00:00:00.000Z', lastUsedAt: null, createdAt: '2026-12-20T00:00:00.000Z', ...over,
  });
  const openPrograms = () => {
    render(<MyGrantsDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'endo.programs.tab' }));
  };
  afterEach(() => { programs.items = []; programs.mayConnect = false; connect.mockClear(); endKey.mockClear(); });

  it('is not there when the admin has not opened it and the user has no key', () => {
    render(<MyGrantsDialog open onClose={vi.fn()} />);
    expect(screen.queryByRole('tab', { name: 'endo.programs.tab' })).toBeNull();
  });

  it('makes a key that only reads unless asked, and shows it once', async () => {
    programs.mayConnect = true;
    openPrograms();
    const make = screen.getByRole('button', { name: 'endo.programs.connect' }) as HTMLButtonElement;
    expect(make.disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox', { name: 'endo.programs.name' }), { target: { value: ' My editor ' } });
    fireEvent.click(make);
    await screen.findByText('apnd_mcp_secret');
    expect(connect).toHaveBeenCalledWith({ name: 'My editor', access: 'read', days: 90 });
    fireEvent.click(screen.getByRole('button', { name: 'endo.programs.keyKept' }));
    expect(screen.queryByText('apnd_mcp_secret')).toBeNull();
  });

  it('ends an active key after a confirmation, also when connecting was closed', async () => {
    programs.items = [program('on'), program('over', { status: 'revoked' })];
    openPrograms();
    expect(screen.getByText('endo.programs.closed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'endo.programs.connect' })).toBeNull();
    const ends = screen.getAllByTitle('endo.programs.end');
    expect(ends).toHaveLength(1);
    fireEvent.click(ends[0]!);
    expect(endKey).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole('button', { name: 'endo.programs.end' });
    fireEvent.click(buttons[buttons.length - 1]!);
    await waitFor(() => expect(endKey).toHaveBeenCalledWith('on'));
  });
});
