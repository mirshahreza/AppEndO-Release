// @vitest-environment jsdom

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { ApiCatalogSettingsSection } from '../ApiCatalogSettingsSection';
import usBundle from '../../../../../core/system-extensions/culture-packs/us/bundle';
import irBundle from '../../../../../core/system-extensions/culture-packs/ir/bundle';
import iqBundle from '../../../../../core/system-extensions/culture-packs/iq/bundle';

const { mutation } = vi.hoisted(() => {
  const mutate = vi.fn();
  return { mutation: () => ({ mutate, isPending: false }) };
});

vi.mock('../../../../../shared/api/queries/apiCatalog', () => ({
  useApiCatalogSettingsQuery: () => ({
    data: {
      enabled: true,
      catalogs: [{
        id: 'core', slug: 'core', titleKey: 'apiCatalog.catalogs.core.title', ownerKind: 'system', sourceKind: 'internal',
        packageId: null, attached: true, operationCount: 3, updatedAt: null,
      }],
    },
    isError: false,
  }),
  useApiCatalogOperationsQuery: () => ({
    data: [{
      id: 'core.users.list', catalogId: 'core', titleKey: 'apiCatalog.ops.core.users.list.title', summary: 's',
      method: 'GET', path: '/api/users', risk: 'read', effectiveRisk: 'write', disabled: false, overrideRisk: 'write',
    }],
    isError: false,
  }),
  useApiCatalogCallLogQuery: () => ({
    data: {
      items: [{
        id: 'l1', userId: 1, username: 'admin', chatSessionId: null, operationId: 'core.users.create', argsRedacted: '{}',
        approval: 'approved', outcome: 'ok', statusCode: 201, durationMs: 40, createdAt: '2026-12-10T10:00:00.000Z',
      }],
      totalCount: 1, page: 1, pageSize: 25,
    },
    isError: false,
  }),
  useSetApiCatalogEnabledMutation: mutation,
  useSetApiCatalogAttachedMutation: mutation,
  useSetApiOperationOverrideMutation: mutation,
  useApiCatalogQuotasQuery: () => ({ data: [], isError: false }),
  useSaveApiCatalogQuotaMutation: mutation,
  useDeleteApiCatalogQuotaMutation: mutation,
}));

const renderSection = () => render(
  <CultureProvider cultureId="us" translationBundleSource="embedded">
    <ApiCatalogSettingsSection />
  </CultureProvider>,
);

describe('Settings → API catalog', () => {
  afterEach(() => cleanup());

  it('shows the switch, the core catalog, operations with their effective risk, and the call log', () => {
    renderSection();
    expect(screen.getByText('Allow EndO to run operations')).toBeTruthy();
    expect(screen.getByText('Built-in (core)')).toBeTruthy();
    expect(screen.getByText('3 operations')).toBeTruthy();
    expect(screen.getByText('List users')).toBeTruthy();
    expect(screen.getAllByText('Write').length).toBeGreaterThan(0);
    expect(screen.getByText('core.users.create')).toBeTruthy();
    expect(screen.getByText('Approved')).toBeTruthy();
    expect(screen.getByText('Call quotas')).toBeTruthy();
    expect(screen.queryByText(/settings\.forms\.apiCatalog\./)).toBeNull();
  });

  it('has Persian and Arabic copy for every key', () => {
    const keys = Object.keys(usBundle).filter((key) => (
      key.startsWith('settings.forms.apiCatalog.') || key.startsWith('settings.sections.api-catalog') || key.startsWith('apiCatalog.')
    ));
    expect(keys.length).toBeGreaterThan(70);
    for (const bundle of [irBundle, iqBundle]) {
      const missing = keys.filter((key) => !bundle[key]);
      expect(missing).toEqual([]);
    }
  });
});
