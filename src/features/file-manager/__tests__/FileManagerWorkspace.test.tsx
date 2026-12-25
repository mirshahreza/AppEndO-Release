// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CultureProvider } from '../../../core/culture/CultureContext';

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { roles: ['ADMIN'] }, isAuthenticated: true }),
}));

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useSearchParams: () => [new URLSearchParams(), vi.fn()],
  };
});

vi.mock('../../../shared/api/queries/file-manager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../shared/api/queries/file-manager')>();
  return {
    ...actual,
    useFileManagerConfigQuery: () => ({
      isLoading: false,
      isError: false,
      data: {
        defaultScope: 'workspace',
        workspaceDir: 'workspace',
        workspaceExists: true,
        projectRootLabel: 'AppEndO',
        projectScopeAvailable: true,
        storageRoots: [],
      },
    }),
    fetchFileManagerEntries: vi.fn(async () => []),
    useFileManagerSearchQuery: () => ({
      isFetching: false,
      data: undefined,
    }),
  };
});

vi.mock('../../../shared/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../shared/ui')>();
  return {
    ...actual,
    useWorkspaceVerticalSplitPanel: () => ({
      size: 320,
      isResizing: false,
      splitHandleProps: {},
    }),
  };
});

describe('FileManagerWorkspace', () => {
  it('renders without crashing', async () => {
    const { FileManagerWorkspace } = await import('../FileManagerWorkspace');
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <CultureProvider cultureId="us">
        <QueryClientProvider client={queryClient}>
          <FileManagerWorkspace />
        </QueryClientProvider>
      </CultureProvider>,
    );

    expect(await screen.findByPlaceholderText('Search files…')).toBeTruthy();
    expect(await screen.findByText('assets')).toBeTruthy();
  });
});