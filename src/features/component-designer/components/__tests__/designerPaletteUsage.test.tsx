// @vitest-environment jsdom

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { CultureProvider } from '../../../../core/culture/CultureContext';
import { DesignerPaletteSidebar } from '../DesignerPaletteSidebar';
import type { DesignerVersionSummary } from '../../../../shared/api/queries/component-designer';

vi.mock('../../../../shared/api/queries/component-usage', () => ({
  useComponentUsageCatalogQuery: () => ({
    data: [{
      componentName: 'Invoice list',
      kind: 'designer',
      lastHitAt: '2026-05-01T10:00:00.000Z',
      hitCount: 12,
      hits30d: 12,
      hits90d: 12,
      hits365d: 12,
    }],
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

const draft: DesignerVersionSummary = {
  id: 'draft-1',
  name: 'Invoice list',
  folder: 'general',
  createdAt: '2026-01-01',
  updatedAt: '2026-02-01',
};

afterEach(() => {
  cleanup();
});

describe('DesignerPaletteSidebar usage (USAGE-3)', () => {
  it('shows last-used and 90d hit line on catalog cards', () => {
    render(
      <CultureProvider cultureId="us">
        <DesignerPaletteSidebar
          paletteSearch=""
          onPaletteSearchChange={vi.fn()}
          onOpenCreate={vi.fn()}
          onRefreshComponents={vi.fn()}
          catalogKindFilter=""
          onCatalogKindFilterChange={vi.fn()}
          onEditComponent={vi.fn()}
          onEditComponentTags={vi.fn()}
          onDuplicateComponent={vi.fn()}
          onDeleteComponent={vi.fn()}
          isComponentActionBusy={false}
          isDraftsLoading={false}
          groups={{ general: [draft] }}
          activeDraftId={null}
          loadingComponentId={null}
        />
      </CultureProvider>,
    );

    expect(screen.getByText(/Last used 2026-05-01 · 12 hits \(90 days\)/)).toBeInTheDocument();
  });
});