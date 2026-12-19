/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const availability = vi.hoisted(() => ({ value: true }));

vi.mock('../hooks/useFeedbackTextToolsAvailable', () => ({
  useFeedbackTextToolsAvailable: () => availability.value,
}));

vi.mock('../../../core/culture/CultureContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../core/culture/CultureContext')>();
  const strings: Record<string, string> = {
    'feedback.askAppendo.button': 'Ask AppEndO',
    'feedback.askAppendo.sessionTitle': 'Ticket #{id}',
    'feedback.askAppendo.prompt': 'Summarize this ticket and suggest the next step.',
  };
  return { ...actual, useCultureT: () => (key: string) => strings[key] ?? key };
});

import { FeedbackAskAppendoButton } from '../components/FeedbackAskAppendoButton';
import { buildFeedbackAskAppendoLaunch } from '../lib/feedbackAskAppendoLaunch';
import { resetEndoLaunchForTests, usePendingEndoLaunch } from '../../../shared/ui/shell/endoLaunch';
import { resetPersistedEndoOpenForTests, usePersistedEndoOpen } from '../../../shared/ui/shell/usePersistedEndoOpen';

const PanelProbe: React.FC = () => {
  const [open] = usePersistedEndoOpen();
  const pending = usePendingEndoLaunch();
  return <output data-testid="probe">{JSON.stringify({ open, pending })}</output>;
};

const probe = () => JSON.parse(screen.getByTestId('probe').textContent ?? '{}');

describe('Ask AppEndO on a Feedback ticket (#443)', () => {
  beforeEach(() => {
    availability.value = true;
    window.localStorage.clear();
    resetPersistedEndoOpenForTests();
    resetEndoLaunchForTests();
  });

  afterEach(() => {
    cleanup();
  });

  it('builds a descriptor with only the ticket type and id plus translated title and prompt', () => {
    const t = (key: string) => ({ 'feedback.askAppendo.sessionTitle': 'تیکت #{id}' }[key] ?? key);
    expect(buildFeedbackAskAppendoLaunch('31', t)).toEqual({
      source: 'feedback-inbox',
      entityType: 'feedback',
      entityId: 31,
      title: 'تیکت #31',
      suggestedPrompt: 'feedback.askAppendo.prompt',
    });
    expect(buildFeedbackAskAppendoLaunch('abc', t)).toBeNull();
  });

  it('opens the AppEndO panel with the ticket launch and sends nothing', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(
      <>
        <FeedbackAskAppendoButton ticket={{ id: '31', pageKey: 'users' }} />
        <PanelProbe />
      </>,
    );
    expect(probe()).toEqual({ open: false, pending: null });

    act(() => {
      fireEvent.click(screen.getByTestId('feedback-ask-appendo'));
    });

    const state = probe();
    expect(state.open).toBe(true);
    expect(state.pending).toMatchObject({
      source: 'feedback-inbox',
      entityType: 'feedback',
      entityId: 31,
      title: 'Ticket #31',
      suggestedPrompt: 'Summarize this ticket and suggest the next step.',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('is hidden when AI is unavailable for this viewer', () => {
    availability.value = false;
    render(<FeedbackAskAppendoButton ticket={{ id: '31', pageKey: 'users' }} />);
    expect(screen.queryByTestId('feedback-ask-appendo')).toBeNull();
  });
});
