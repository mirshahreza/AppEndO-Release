// @vitest-environment jsdom

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { MyApiConnectionsSection } from '../MyApiConnectionsSection';
import usBundle from '../../../../../core/system-extensions/culture-packs/us/bundle';
import irBundle from '../../../../../core/system-extensions/culture-packs/ir/bundle';
import iqBundle from '../../../../../core/system-extensions/culture-packs/iq/bundle';

vi.mock('../../../../../shared/api/queries/apiCatalogUserConnections', () => ({
  useApiCatalogUserFamiliesQuery: () => ({
    data: [{
      id: 'f1',
      slug: 'demo',
      titleKey: 'apiCatalog.catalogs.core.title',
      authKind: 'api_key',
    }],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useApiCatalogUserConnectionsQuery: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useDisconnectApiCatalogConnectionMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useConnectApiCatalogApiKeyMutation: () => ({ mutate: vi.fn(), isPending: false }),
  startApiCatalogOAuthFlow: vi.fn(),
  pollApiCatalogOAuthSession: vi.fn(),
}));

const renderSection = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CultureProvider cultureId="us" translationBundleSource="embedded">
        <MyApiConnectionsSection />
      </CultureProvider>
    </QueryClientProvider>,
  );
};

describe('Settings → My API connections', () => {
  afterEach(() => cleanup());

  it('lists connectable families and empty connected state', () => {
    renderSection();
    expect(screen.getByText('You have no connections yet.')).toBeTruthy();
    expect(screen.getByText('Built-in (core)')).toBeTruthy();
    expect(screen.getByText('Connect')).toBeTruthy();
    expect(screen.queryByText(/settings\.forms\.apiMyConnections\./)).toBeNull();
  });

  it('has Persian and Arabic copy for every key', () => {
    const keys = Object.keys(usBundle).filter((key) => (
      key.startsWith('settings.forms.apiMyConnections.') || key.startsWith('settings.sections.api-my-connections')
    ));
    expect(keys.length).toBeGreaterThan(10);
    for (const bundle of [irBundle, iqBundle]) {
      const missing = keys.filter((key) => !bundle[key]);
      expect(missing).toEqual([]);
    }
  });
});