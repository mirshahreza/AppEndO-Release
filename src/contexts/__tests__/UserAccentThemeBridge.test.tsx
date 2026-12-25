// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  persist: vi.fn(async () => true),
  patch: vi.fn(),
  user: { id: 1 } as { id: number } | null,
  context: {} as Record<string, unknown>,
}));
vi.mock('react-router-dom', () => ({ useLocation: () => ({ pathname: '/studio' }) }));
vi.mock('../AuthContext', () => ({ useAuth: () => ({ isAuthenticated: m.user !== null, currentUser: m.user }) }));
vi.mock('../ClientContextContext', () => ({ useClientContext: () => ({ clientContext: m.context, patchClientContext: m.patch }) }));
vi.mock('../../shared/api/queries/portalTheme', () => ({ usePortalThemeQuery: () => ({ data: { studioDefaultAccentHex: '#112233' } }) }));
vi.mock('../../shared/theme/userAccentThemePersistence', () => ({
  persistUserAccentTheme: m.persist,
  resetAccentThemeDefinitionIdCache: vi.fn(),
}));

import { AccentThemeProvider, useAccentTheme } from '../AccentThemeContext';
import { UserAccentThemeBridge } from '../UserAccentThemeBridge';

describe('UserAccentThemeBridge (#326)', () => {
  let root: Root;
  let pick: (hex: string) => void = () => {};
  const Probe = () => {
    const { setAccentColor } = useAccentTheme();
    pick = (hex) => setAccentColor(hex, 'default');
    return null;
  };
  const render = () => act(async () => {
    root.render(<AccentThemeProvider><UserAccentThemeBridge /><Probe /></AccentThemeProvider>);
  });
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    m.persist.mockClear();
    m.user = { id: 1 };
    root = createRoot(document.createElement('div'));
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
  });

  it('saves nothing when the page only applies a default', async () => {
    await render();
    await wait(2000);
    expect(m.persist).not.toHaveBeenCalled();
  });

  it('saves a pick once, and not again for the next user', async () => {
    await render();
    await act(async () => { pick('#cc3344'); });
    await wait(2000);
    expect(m.persist).toHaveBeenCalledTimes(1);
    m.user = null;
    await render();
    m.user = { id: 2 };
    await render();
    await wait(2000);
    expect(m.persist).toHaveBeenCalledTimes(1);
  });
});
