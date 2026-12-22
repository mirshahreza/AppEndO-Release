// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CultureProvider } from '../../../app/platform/CultureContext';
import { PlatformMountProvider } from '../../../app/platform/PlatformMountContext';
import { ShellHeaderOverrideProvider } from '../../../layouts/adminShell/ShellHeaderOverrideContext';
import { DataSourcesWorkspace } from '../components/DataSourcesWorkspace';
import { DataSourceType } from '../../../shared/api/contracts/data-sources/types';

const testMount = {
  id: 'studio',
  pathPrefix: '/studio',
  name: 'Studio',
  enabled: true,
  defaultRoute: '/studio',
  designerRoutePropagation: 'none' as const,
  authProfile: { requireAuth: true },
};

const mockItems = [
  {
    id: 'ds-1',
    name: 'Production Warehouse',
    type: DataSourceType.POSTGRES,
    host: 'localhost',
    port: 5433,
    database: 'AppEnd',
    status: 'connected' as const,
    isDefault: true,
    created_at: '2024-01-15T10:00:00.000Z',
    created_by: 'admin',
    updated_at: '',
  },
  {
    id: 'ds-2',
    name: 'Customer Service Legacy',
    type: DataSourceType.MYSQL,
    host: 'db.example.com',
    port: 3306,
    database: 'legacy',
    status: 'disconnected' as const,
    created_at: '2024-03-10T10:00:00.000Z',
    updated_at: '2024-03-11T10:00:00.000Z',
  },
];

const renderDataSources = (initialPath = '/studio/data-sources') => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <CultureProvider cultureId="us" translationBundleSource="embedded">
          <ShellHeaderOverrideProvider>
            <PlatformMountProvider mount={testMount}>
              <DataSourcesWorkspace />
            </PlatformMountProvider>
          </ShellHeaderOverrideProvider>
        </CultureProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

vi.mock('@heroui/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@heroui/react')>();
  return {
    ...actual,
    Tooltip: {
      Root: ({ children }: { children: React.ReactNode }) => <>{children}</>,
      Trigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
      Content: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    },
  };
});

vi.mock('../../../shared/ui/HeroFieldControls', async (importOriginal) => {
  // Spread real exports first — AiAssistInput/AiAssistTextarea/AiCustomPromptDialog pull
  // UiInputCore/UiTextareaCore/etc. directly from this module, so hand-listing only the
  // controls below (as this mock used to do) breaks the moment those internals change.
  const actual = await importOriginal<typeof import('../../../shared/ui/HeroFieldControls')>();
  return {
    ...actual,
    UiInput: ({ value, onChange, placeholder, ariaLabel, type }: {
      value?: string | number;
      onChange?: React.ChangeEventHandler<HTMLInputElement>;
      placeholder?: string;
      ariaLabel?: string;
      type?: string;
    }) => (
      <input
        type={type}
        value={value ?? ''}
        onChange={onChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
    ),
    UiSelect: ({ value, onChange, ariaLabel, children }: {
      value?: string;
      onChange?: React.ChangeEventHandler<HTMLSelectElement>;
      ariaLabel?: string;
      children?: React.ReactNode;
    }) => (
      <select value={value ?? ''} onChange={onChange} aria-label={ariaLabel}>
        {children}
      </select>
    ),
    UiCheckbox: ({ checked, onChange }: {
      checked?: boolean;
      onChange?: (event: { target: { checked: boolean } }) => void;
    }) => (
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(event: any) => onChange?.({ target: { checked: event.target.checked } })}
      />
    ),
  };
});

const resolveFetchPath = (input: RequestInfo | URL): string => {
  const raw = typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.pathname + input.search
      : input.url;
  try {
    return new URL(raw, 'http://localhost').pathname + new URL(raw, 'http://localhost').search;
  } catch {
    return raw;
  }
};

const CHAT_CAPABILITIES = {
  chat: true,
  streaming: true,
  vision: false,
  tools: false,
  embeddings: false,
  imageGeneration: false,
  speechToText: false,
  textToSpeech: false,
};

describe('DataSources Page', () => {
  beforeEach(() => {
    cleanup();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = resolveFetchPath(input);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (path === '/api/data-sources' || path.startsWith('/api/data-sources?')) {
        return new Response(JSON.stringify({ success: true, items: mockItems }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (path === '/api/ai/settings') {
        return new Response(JSON.stringify({ success: true, ai: { enabled: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (path === '/api/ai/models/available') {
        return new Response(JSON.stringify({
          success: true,
          enabled: true,
          defaultModelId: 'gpt-test',
          models: [
            {
              id: 'gpt-test',
              name: 'GPT Test',
              provider: 'openai',
              providerLabel: 'OpenAI',
              modelId: 'gpt-4.1',
              isDefault: true,
              hasApiKey: true,
              capabilities: CHAT_CAPABILITIES,
            },
            {
              id: 'gpt-strong',
              name: 'GPT Strong',
              provider: 'openai',
              providerLabel: 'OpenAI',
              modelId: 'gpt-4.1',
              isDefault: false,
              hasApiKey: true,
              capabilities: CHAT_CAPABILITIES,
            },
          ],
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ success: false, error: 'Not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders toolbar actions and data source rows from the API', async () => {
    renderDataSources();

    expect(screen.getByText('Test all')).toBeInTheDocument();
    expect(screen.getByText('New')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Production Warehouse')).toBeInTheDocument();
      expect(screen.getByText('Customer Service Legacy')).toBeInTheDocument();
    });

    expect(screen.getByText('2 data sources')).toBeInTheDocument();
  });

  it('opens delete confirmation modal instead of window.confirm', async () => {
    renderDataSources();

    await screen.findByText('Customer Service Legacy');

    const deleteButtons = screen.getAllByLabelText('Delete');
    fireEvent.click(deleteButtons[0]);

    expect(screen.getByRole('button', { name: 'Delete data source' })).toBeInTheDocument();
    expect(screen.getByText(/This action cannot be undone/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('keeps the delete confirm open with the reason when the server refuses', async () => {
    renderDataSources();
    await screen.findByText('Customer Service Legacy');
    fireEvent.click(screen.getAllByLabelText('Delete')[0]);

    const listFetch = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => (
      init?.method === 'DELETE'
        ? new Response(JSON.stringify({ success: false, error: 'Two models use this data source.' }), { status: 409 })
        : listFetch(input, init)
    )));
    const dialog = screen.getByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete data source' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Two models use this data source.');
    expect(within(dialog).getByRole('button', { name: 'Delete data source' })).toBeEnabled();
  });
});
