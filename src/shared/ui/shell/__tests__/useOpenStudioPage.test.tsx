// @vitest-environment jsdom

import React from 'react';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOpenStudioPage } from '../useOpenStudioPage';

const { navigateShell, mount } = vi.hoisted(() => ({
  navigateShell: vi.fn(),
  mount: { current: null as { id: string; pathPrefix: string } | null },
}));

vi.mock('../useShellNavigate', () => ({ useShellNavigate: () => navigateShell }));
vi.mock('../../../../app/platform/PlatformMountContext', () => ({ useOptionalPlatformMount: () => mount.current }));

const open = (from: string, relativePath: string) => {
  const { result } = renderHook(() => useOpenStudioPage(), {
    wrapper: ({ children }) => <MemoryRouter initialEntries={[from]}>{children}</MemoryRouter>,
  });
  result.current(relativePath);
  return navigateShell.mock.calls[0]?.[0];
};

describe('useOpenStudioPage', () => {
  beforeEach(() => {
    navigateShell.mockClear();
  });

  it('adds the studio segment on a culture mount', () => {
    mount.current = { id: 'us', pathPrefix: '/us' };
    expect(open('/us/studio/client-components', 'base-components/crud-set')).toBe('/us/studio/base-components/crud-set');
  });

  it('does not repeat the segment on the studio mount', () => {
    mount.current = { id: 'studio', pathPrefix: '/studio' };
    expect(open('/studio/server-functions', 'dev-reference')).toBe('/studio/dev-reference');
  });
});
