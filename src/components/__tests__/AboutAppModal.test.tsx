// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AboutAppModal } from '../AboutAppModal';
import { CultureProvider } from '../../core/culture/CultureContext';
import { bootstrapCultureRegistry } from '../../core/culture/CultureRegistry';
import { DEFAULT_PORTAL_ABOUT_BODY, DEFAULT_PORTAL_ABOUT_TITLE } from '../../shared/api/contracts/platform/portalBrand';
import { PROJECT_STANDARDS } from '../../config/projectStandards';
import { ensurePackageCultureOverlays } from '../../core/culture/embeddedTranslationBundles';

vi.mock('../../shared/api/client', () => ({
  apiGet: vi.fn(async (path: string) => {
    if (path === '/api/release-info') {
      return {
        data: {
          success: true,
          releaseTag: 'release/v0.0.26',
          platformVersion: '0.0.26',
          verticalProductPackageVersion: '0.3.34',
          standardsVersion: PROJECT_STANDARDS.version,
          buildDateUtc: '2026-11-24T06:00:00.000Z',
          commitSha: 'abcdef12',
        },
        response: new Response(),
      };
    }
    if (path === '/api/release-info/changelog') {
      return {
        data: {
          success: true,
          sections: [{ version: '0.0.1', date: '2026-01-01', bodyMarkdown: '### Added\n\n- Test' }],
        },
        response: new Response(),
      };
    }
    throw new Error(`unexpected ${path}`);
  }),
  isAbortError: () => false,
}));

const renderAbout = (ui: React.ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('AboutAppModal portal brand', () => {
  beforeEach(() => {
    bootstrapCultureRegistry();
  });

  afterEach(() => {
    cleanup();
  });

  it('uses built-in About copy when the portal has no identity fields', async () => {
    renderAbout(
      <CultureProvider cultureId="us">
        <AboutAppModal
          open
          onClose={() => undefined}
          brand={{ title: 'Studio', hasCustomBrand: false }}
        />
      </CultureProvider>,
    );

    expect(screen.getByText(DEFAULT_PORTAL_ABOUT_TITLE)).toBeInTheDocument();
    expect(screen.getByText(DEFAULT_PORTAL_ABOUT_BODY)).toBeInTheDocument();
    // No invented version values while the details load.
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('release/v0.0.0')).not.toBeInTheDocument();
    expect(await screen.findByText('Release')).toBeInTheDocument();
    expect(screen.getByText('Product package')).toBeInTheDocument();
    expect(screen.getByText('AppEndO standards')).toBeInTheDocument();
    expect(screen.getByText('Build date')).toBeInTheDocument();
    expect(screen.getByText('Commit')).toBeInTheDocument();
    expect(screen.queryByText(/github\.com/i)).not.toBeInTheDocument();
  });

  it('renders portal about copy and never shows GitHub', () => {
    renderAbout(
      <CultureProvider cultureId="us">
        <AboutAppModal
          open
          onClose={() => undefined}
          brand={{
            title: 'Harbor',
            aboutTitle: 'About Harbor',
            aboutBody: 'A storefront portal.',
            hasCustomBrand: true,
          }}
        />
      </CultureProvider>,
    );

    expect(screen.getByText('About Harbor')).toBeInTheDocument();
    expect(screen.getByText('A storefront portal.')).toBeInTheDocument();
    expect(screen.queryByText(DEFAULT_PORTAL_ABOUT_TITLE)).not.toBeInTheDocument();
    expect(screen.queryByText(/github\.com/i)).not.toBeInTheDocument();
    expect(screen.queryByText('https://github.com/append-os/appendo')).not.toBeInTheDocument();
  });

  it('shows private-vertical package version in the version details', async () => {
    renderAbout(
      <CultureProvider cultureId="us">
        <AboutAppModal
          open
          onClose={() => undefined}
          brand={{ title: 'private-vertical', hasCustomBrand: false }}
          showVerticalProductPackageVersion
        />
      </CultureProvider>,
    );

    expect(await screen.findByText('private-vertical/v0.0.26')).toBeInTheDocument();
    expect(screen.getByLabelText('Version details')).toBeInTheDocument();
    expect(screen.getByText('v0.3.34')).toHaveAttribute('dir', 'ltr');
  });

  it('uses culture About copy and RTL for private-vertical public while version values stay LTR', async () => {
    await ensurePackageCultureOverlays();
    renderAbout(
      <CultureProvider cultureId="iq" translationBundleSource="embedded">
        <AboutAppModal
          open
          onClose={() => undefined}
          brand={{
            title: 'private-vertical electronic identity system',
            aboutTitle: 'private-vertical electronic identity system',
            aboutBody: 'Official private-vertical membership registration and public identity flows for the National Wisdom Movement.',
            hasCustomBrand: true,
          }}
          showVerticalProductPackageVersion
        />
      </CultureProvider>,
    );

    expect(screen.getByText('عن النظام', { selector: 'h3' })).toBeInTheDocument();
    expect(screen.getByText(/نظام هويتي الإلكتروني/)).toBeInTheDocument();
    expect(screen.queryByText(/electronic identity system/i)).not.toBeInTheDocument();
    const content = screen.getByText(/نظام هويتي الإلكتروني/).closest('[dir="rtl"]');
    expect(content).not.toBeNull();
    expect(screen.getByText(`v${PROJECT_STANDARDS.version}`)).toHaveAttribute('dir', 'ltr');
  });
});