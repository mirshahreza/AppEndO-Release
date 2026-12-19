// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { PlatformRuntimeConfig } from '../../../shared/api/contracts/platform/types';

vi.mock('../PlatformConfigProvider', () => ({
  usePlatformConfig: vi.fn(),
}));

const authState = {
  isAuthenticated: false,
  isLoading: false,
  currentUser: null as null | { id: number },
};

const bootState = {
  isLoading: false,
  isPending: false,
  isFetching: false,
  data: undefined as undefined | { runtimeConfig: { mounts: unknown[] } },
};

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('../../../shared/api/queries/boot', () => ({
  useAppBootQuery: () => bootState,
}));

import { ExperienceHost } from '../ExperienceHost';
import { usePlatformConfig } from '../PlatformConfigProvider';

const LoginProbe = () => {
  const location = useLocation();
  return <div>login {location.search}</div>;
};

describe('ExperienceHost logged-out boot', () => {
  afterEach(() => {
    cleanup();
    authState.isAuthenticated = false;
    authState.isLoading = false;
    authState.currentUser = null;
    bootState.isFetching = false;
    bootState.isLoading = false;
    bootState.isPending = false;
  });

  it('redirects /us/studio to login when mounts are empty', () => {
    vi.mocked(usePlatformConfig).mockReturnValue({
      config: {
        mounts: [],
        shells: [],
        shellRules: [],
        pageModules: [],
        bindings: [],
        navigations: [],
        version: 'test',
      } as PlatformRuntimeConfig,
      version: 'test',
      enabledCulturePackIds: ['us'],
      refetch: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/us/studio']}>
        <Routes>
          <Route path="/us/*" element={<ExperienceHost mountId="us" />} />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText(/login/).textContent).toContain('return=%2Fus%2Fstudio');
  });

  it('does not bounce a signed-in user to login while boot is reloading empty mounts', () => {
    authState.isAuthenticated = true;
    authState.currentUser = { id: 7 };
    bootState.isFetching = true;
    vi.mocked(usePlatformConfig).mockReturnValue({
      config: {
        mounts: [],
        shells: [],
        shellRules: [],
        pageModules: [],
        bindings: [],
        navigations: [],
        version: 'test',
      } as PlatformRuntimeConfig,
      version: 'test',
      enabledCulturePackIds: ['us'],
      refetch: async () => undefined,
    });

    render(
      <MemoryRouter initialEntries={['/us/studio']}>
        <Routes>
          <Route path="/us/*" element={<ExperienceHost mountId="us" />} />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('app-route-loading')).toBeTruthy();
    expect(screen.queryByText(/return=%2Fus%2Fstudio/)).toBeNull();
  });
});
