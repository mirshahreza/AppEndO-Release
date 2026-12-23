// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import React, { useState } from 'react';
import { useWorkspaceOverlayDeepLink } from '../useWorkspaceOverlayDeepLink';
import { WORKSPACE_OVERLAY_QUERY_PARAM } from '../workspaceOverlayDeepLink';

function OverlayHarness(props: {
  activeToken: string | null;
  openFromUrl: (token: string) => void;
}) {
  useWorkspaceOverlayDeepLink({
    enabled: true,
    activeToken: props.activeToken,
    openFromUrl: props.openFromUrl,
  });
  const [params] = useSearchParams();
  return <span data-testid="overlay">{params.get(WORKSPACE_OVERLAY_QUERY_PARAM) ?? ''}</span>;
}

function ToggleOverlayPage() {
  const [token, setToken] = useState<string | null>(null);
  const openFromUrl = vi.fn();
  return (
    <div>
      <button type="button" onClick={() => setToken('dialog/create')}>open</button>
      <button type="button" onClick={() => setToken(null)}>close</button>
      <OverlayHarness activeToken={token} openFromUrl={openFromUrl} />
    </div>
  );
}

describe('useWorkspaceOverlayDeepLink', () => {
  afterEach(() => {
    cleanup();
  });

  it('opens from URL once and does not re-open when openFromUrl identity changes', async () => {
    const openFromUrl = vi.fn();
    const openFromUrlV2 = vi.fn();
    let handler = openFromUrl;

    const { rerender } = render(
      <MemoryRouter initialEntries={['/page?overlay=panel%2Fdesigner']}>
        <Routes>
          <Route
            path="/page"
            element={<OverlayHarness activeToken={null} openFromUrl={handler} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(openFromUrl).toHaveBeenCalledTimes(1);
      expect(openFromUrl).toHaveBeenCalledWith('panel/designer');
    });

    handler = openFromUrlV2;
    rerender(
      <MemoryRouter initialEntries={['/page?overlay=panel%2Fdesigner']}>
        <Routes>
          <Route
            path="/page"
            element={<OverlayHarness activeToken={null} openFromUrl={handler} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(openFromUrlV2).not.toHaveBeenCalled();
  });

  it('writes overlay when UI opens and clears when activeToken is null', async () => {
    render(
      <MemoryRouter initialEntries={['/page']}>
        <Routes>
          <Route path="/page" element={<ToggleOverlayPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('overlay').textContent).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'open' }));

    await waitFor(() => {
      expect(screen.getByTestId('overlay').textContent).toBe('dialog/create');
    });

    fireEvent.click(screen.getByRole('button', { name: 'close' }));

    await waitFor(() => {
      expect(screen.getByTestId('overlay').textContent).toBe('');
    });
  });

  /** One page with two hook instances, like the Data Studio model page and its dialogs. */
  function TwoWriters({ writes, loaded = true }: { writes: string[]; loaded?: boolean }) {
    const [page, setPage] = useState<string | null>(null);
    const [dialog, setDialog] = useState<string | null>(null);
    useWorkspaceOverlayDeepLink({
      enabled: true,
      activeToken: page,
      openFromUrl: (token) => { if (token.startsWith('panel/')) setPage(token); },
    });
    useWorkspaceOverlayDeepLink({
      enabled: loaded,
      activeToken: dialog,
      openFromUrl: (token) => { if (token.startsWith('dialog/')) setDialog(token); },
    });
    const [params] = useSearchParams();
    const overlay = params.get(WORKSPACE_OVERLAY_QUERY_PARAM) ?? '';
    if (writes[writes.length - 1] !== overlay) {
      writes.push(overlay);
    }
    return (
      <div>
        <span data-testid="overlay">{overlay}</span>
        <span data-testid="open">{[page, dialog].filter(Boolean).join(' ')}</span>
        <button type="button" onClick={() => setPage('panel/designer')}>open panel</button>
        <button type="button" onClick={() => setPage(null)}>close panel</button>
        <button type="button" onClick={() => setDialog('dialog/identity')}>open dialog</button>
        <button type="button" onClick={() => setDialog(null)}>close dialog</button>
      </div>
    );
  }

  const overlayText = () => screen.getByTestId('overlay').textContent;
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

  it('leaves a token written by another instance on the same page alone', async () => {
    const writes: string[] = [];
    render(<MemoryRouter initialEntries={['/page']}><TwoWriters writes={writes} /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'open dialog' }));
    await settle();
    expect(writes).toEqual(['', 'dialog/identity']);

    fireEvent.click(screen.getByRole('button', { name: 'close dialog' }));
    await settle();
    expect(writes).toEqual(['', 'dialog/identity', '']);
  });

  it('shows the last opened overlay and goes back to the one still open', async () => {
    const writes: string[] = [];
    render(<MemoryRouter initialEntries={['/page']}><TwoWriters writes={writes} /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'open panel' }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'open dialog' }));
    await settle();
    expect(overlayText()).toBe('dialog/identity');

    fireEvent.click(screen.getByRole('button', { name: 'close dialog' }));
    await settle();
    expect(overlayText()).toBe('panel/designer');
    expect(writes.length).toBeLessThanOrEqual(5);

    fireEvent.click(screen.getByRole('button', { name: 'close panel' }));
    await settle();
    expect(overlayText()).toBe('');
  });

  it('keeps the link while its records load and opens it afterwards', async () => {
    const page = (loaded: boolean) => (
      <MemoryRouter initialEntries={['/page?overlay=dialog%2Fidentity']}>
        <TwoWriters writes={[]} loaded={loaded} />
      </MemoryRouter>
    );
    const { rerender } = render(page(false));
    await settle();
    expect(overlayText()).toBe('dialog/identity');
    expect(screen.getByTestId('open').textContent).toBe('');

    rerender(page(true));
    await settle();
    expect(screen.getByTestId('open').textContent).toBe('dialog/identity');
    expect(overlayText()).toBe('dialog/identity');
  });
});
