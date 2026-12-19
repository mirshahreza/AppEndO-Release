// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { useCultureT } from '../../../../core/culture/CultureContext';
import { ENDO_OPEN_STORAGE_KEY } from '../../endoPreferences';
import { EndoHost } from '../EndoHost';
import { resetPersistedEndoOpenForTests } from '../usePersistedEndoOpen';

const lazyPanelSpy = vi.fn();

const CultureProbePanel = () => {
  const t = useCultureT();
  return <div data-testid="endo-panel">{t('endo.panel.closeChat')}</div>;
};

vi.mock('../../../../components/LazyEndoPanel', () => ({
  LazyEndoPanel: (props: { isOpen: boolean }) => {
    lazyPanelSpy(props);
    return props.isOpen ? <CultureProbePanel /> : null;
  },
}));

// The launch deep-link effect (CACL) reads AI models through React Query; it is not part of
// what these tests check, which is when the panel shows.
vi.mock('../EndoLaunchDeepLinkEffect', () => ({
  EndoLaunchDeepLinkEffect: () => null,
}));

vi.mock('../../../lib/aiPageContextStore', () => ({
  useAiPageContextEnrichment: () => null,
}));

const authState = {
  isAuthenticated: true,
};

vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => authState,
}));

describe('EndoHost', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetPersistedEndoOpenForTests();
    lazyPanelSpy.mockClear();
    authState.isAuthenticated = true;
  });

  it('hides the panel on public auth surfaces even when open state is persisted', () => {
    window.localStorage.setItem(ENDO_OPEN_STORAGE_KEY, 'true');
    resetPersistedEndoOpenForTests();

    render(
      <MemoryRouter initialEntries={['/login']}>
        <EndoHost />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('endo-panel')).toBeNull();
    expect(window.localStorage.getItem(ENDO_OPEN_STORAGE_KEY)).toBe('false');
    expect(lazyPanelSpy).not.toHaveBeenCalled();
  });

  it('hides the panel when the session is not authenticated', () => {
    window.localStorage.setItem(ENDO_OPEN_STORAGE_KEY, 'true');
    resetPersistedEndoOpenForTests();
    authState.isAuthenticated = false;

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <EndoHost />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('endo-panel')).toBeNull();
    expect(window.localStorage.getItem(ENDO_OPEN_STORAGE_KEY)).toBe('false');
    expect(lazyPanelSpy).not.toHaveBeenCalled();
  });

  it('renders the panel for authenticated app routes when open', () => {
    window.localStorage.setItem(ENDO_OPEN_STORAGE_KEY, 'true');
    resetPersistedEndoOpenForTests();

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <EndoHost />
      </MemoryRouter>,
    );

    expect(screen.getAllByTestId('endo-panel').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Close chat').length).toBeGreaterThan(0);
    expect(lazyPanelSpy).toHaveBeenCalledWith(expect.objectContaining({ isOpen: true }));
  });
});
