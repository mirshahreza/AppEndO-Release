// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  save: vi.fn(async (_patch: unknown) => ({})),
  session: undefined as unknown,
  user: { id: 1 },
}));
vi.mock('react-router-dom', () => ({ useLocation: () => ({ pathname: '/studio' }) }));
vi.mock('../AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, currentUser: m.user }) }));
vi.mock('../../shared/api/queries/appearance', () => ({
  useAppearanceSession: () => ({ data: m.session, isError: false }),
  saveUserShellExperience: m.save,
}));

import { ShellExperienceProvider, useShellExperience } from '../ShellExperienceContext';
import { UserShellExperienceBridge } from '../UserShellExperienceBridge';

const sessionWith = (sidebarCollapsed: boolean, navExpandedGroups: string[]) => ({
  success: true,
  mountId: 'us',
  userExperience: null,
  isAdmin: false,
  effective: { sidebarCollapsed, navExpandedGroups, allowUserSidebarPreference: true, sidebarExpandedWidthPx: 250 },
});

describe('UserShellExperienceBridge (#326)', () => {
  let root: Root;
  let shell: ReturnType<typeof useShellExperience>;
  const Probe = () => {
    shell = useShellExperience();
    return null;
  };
  const render = () => act(async () => {
    root.render(<ShellExperienceProvider mountId="us"><UserShellExperienceBridge /><Probe /></ShellExperienceProvider>);
  });
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    m.save.mockReset().mockResolvedValue({});
    m.session = undefined;
    root = createRoot(document.createElement('div'));
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
  });

  it('saves nothing while the session is slow, nor when it arrives', async () => {
    await render();
    await wait(2000);
    m.session = sessionWith(true, ['Development', 'Records']);
    await render();
    await wait(2000);
    expect(shell.sidebarCollapsed).toBe(true);
    expect(m.save).not.toHaveBeenCalled();
  });

  it('saves each change of the user once', async () => {
    m.session = sessionWith(false, ['Development']);
    await render();
    await act(async () => { shell.setSidebarCollapsed(true); });
    await wait(2000);
    expect(m.save).toHaveBeenCalledTimes(1);
    expect(m.save).toHaveBeenCalledWith({ version: 1, sidebarCollapsed: true, navExpandedGroups: ['Development'] });
    await act(async () => { shell.setSidebarCollapsed(false); });
    await wait(2000);
    expect(m.save).toHaveBeenCalledTimes(2);
  });

  it('sends the change back to the old value after a failed save', async () => {
    m.session = sessionWith(false, []);
    await render();
    m.save.mockRejectedValueOnce(new Error('offline'));
    await act(async () => { shell.setSidebarCollapsed(true); });
    await wait(2000);
    await act(async () => { shell.setSidebarCollapsed(false); });
    await wait(2000);
    expect(m.save).toHaveBeenCalledTimes(2);
  });
});
