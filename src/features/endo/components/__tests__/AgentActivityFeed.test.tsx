// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AgentActivityFeed } from '../AgentActivityFeed';

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

afterEach(() => {
  cleanup();
});

const doneStep = {
  id: '1',
  name: 'read_file',
  args: { path: 'src/foo.ts' },
  status: 'done' as const,
  activityTitle: 'Reading src/foo.ts',
  intention: 'Review file contents before making changes',
  result: { ok: true, summary: 'Read complete' },
};

describe('AgentActivityFeed', () => {
  it('shows one status line while running and the steps only after a click', () => {
    render(
      <AgentActivityFeed
        isActive
        thinking="Reading the member list"
        steps={[{ ...doneStep, status: 'running' }]}
      />,
    );

    const feed = screen.getByTestId('agent-activity-feed');
    expect(within(feed).getByText('endo.thinking.working')).toBeTruthy();
    expect(within(feed).queryByText('Reading src/foo.ts')).toBeNull();
    expect(within(feed).queryByText('Reading the member list')).toBeNull();

    fireEvent.click(within(feed).getByTestId('agent-activity-details-toggle'));

    expect(within(feed).getByText('Reading src/foo.ts')).toBeTruthy();
    expect(within(feed).getByText('Reading the member list')).toBeTruthy();
  });

  it('stays closed after the run finishes and can be reopened', () => {
    const { rerender } = render(<AgentActivityFeed isActive steps={[{ ...doneStep, status: 'running' }]} />);
    rerender(<AgentActivityFeed isActive={false} steps={[doneStep]} />);

    const feed = screen.getByTestId('agent-activity-feed');
    expect(within(feed).getByText('endo.tools.completedOneStep')).toBeTruthy();
    expect(within(feed).queryByText('Review file contents before making changes')).toBeNull();

    const toggle = within(feed).getByTestId('agent-activity-details-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(within(feed).getByText('Review file contents before making changes')).toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps the details open after the run when the user opened them', () => {
    const { rerender } = render(<AgentActivityFeed isActive steps={[{ ...doneStep, status: 'running' }]} />);
    fireEvent.click(screen.getByTestId('agent-activity-details-toggle'));
    rerender(<AgentActivityFeed isActive={false} steps={[doneStep]} />);
    expect(screen.getByText('Reading src/foo.ts')).toBeTruthy();
  });

  it('lists the run notes only inside the details', () => {
    render(<AgentActivityFeed isActive notes={['Implementing your request']} />);
    expect(screen.queryByText('Implementing your request')).toBeNull();
    fireEvent.click(screen.getByTestId('agent-activity-details-toggle'));
    expect(screen.getByText('Implementing your request')).toBeTruthy();
  });

  it('says that a step failed without opening the details', () => {
    const { rerender } = render(<AgentActivityFeed isActive steps={[{ ...doneStep, status: 'running' }]} />);
    rerender(<AgentActivityFeed isActive={false} steps={[{ ...doneStep, status: 'error' }]} />);
    expect(screen.getByText('endo.tools.oneStepFailed')).toBeTruthy();
    expect(screen.queryByText('Reading src/foo.ts')).toBeNull();
  });
});
