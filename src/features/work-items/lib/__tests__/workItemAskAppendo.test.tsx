/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const availability = vi.hoisted(() => ({ value: true }));

vi.mock('../../../../shared/ui/shell/useEndoLaunchAvailable', () => ({
  useEndoLaunchAvailable: () => availability.value,
}));

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/culture/CultureContext')>();
  const strings: Record<string, string> = {
    'shell.inbox.workItem.askAppendo.button': 'Ask AppEndO',
    'shell.inbox.workItem.askAppendo.sessionTitle': 'Work item #{id}',
    'shell.inbox.workItem.askAppendo.prompt': 'Summarize this work item and suggest the next step.',
  };
  return { ...actual, useCultureT: () => (key: string) => strings[key] ?? key };
});

import { WorkItemAskAppendoButton } from '../../components/WorkItemAskAppendoButton';
import { buildWorkItemAskAppendoLaunch } from '../workItemAskAppendoLaunch';
import { resetEndoLaunchForTests, usePendingEndoLaunch } from '../../../../shared/ui/shell/endoLaunch';
import { resetPersistedEndoOpenForTests, usePersistedEndoOpen } from '../../../../shared/ui/shell/usePersistedEndoOpen';

const PanelProbe: React.FC = () => {
  const [open] = usePersistedEndoOpen();
  const pending = usePendingEndoLaunch();
  return <output data-testid="probe">{JSON.stringify({ open, pending })}</output>;
};

const probe = () => JSON.parse(screen.getByTestId('probe').textContent ?? '{}');

describe('Ask AppEndO on a Work Item (CACL, #331)', () => {
  beforeEach(() => {
    availability.value = true;
    window.localStorage.clear();
    resetPersistedEndoOpenForTests();
    resetEndoLaunchForTests();
  });

  afterEach(() => {
    cleanup();
  });

  it('builds a descriptor with only the item type and id plus translated title and prompt', () => {
    const t = (key: string) => ({ 'shell.inbox.workItem.askAppendo.sessionTitle': 'کار #{id}' }[key] ?? key);
    expect(buildWorkItemAskAppendoLaunch(42, t)).toEqual({
      source: 'personal-inbox-work-item',
      entityType: 'work-item',
      entityId: 42,
      title: 'کار #42',
      suggestedPrompt: 'shell.inbox.workItem.askAppendo.prompt',
    });
    expect(buildWorkItemAskAppendoLaunch(0, t)).toBeNull();
  });

  it('opens the AppEndO panel with the work item launch and sends nothing', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(
      <>
        <WorkItemAskAppendoButton workItemId={42} />
        <PanelProbe />
      </>,
    );
    expect(probe()).toEqual({ open: false, pending: null });

    act(() => {
      fireEvent.click(screen.getByTestId('work-item-ask-appendo'));
    });

    const state = probe();
    expect(state.open).toBe(true);
    expect(state.pending).toMatchObject({
      source: 'personal-inbox-work-item',
      entityType: 'work-item',
      entityId: 42,
      title: 'Work item #42',
      suggestedPrompt: 'Summarize this work item and suggest the next step.',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('is hidden when AppEndO chat is not available to this viewer', () => {
    availability.value = false;
    render(<WorkItemAskAppendoButton workItemId={42} />);
    expect(screen.queryByTestId('work-item-ask-appendo')).toBeNull();
  });
});
