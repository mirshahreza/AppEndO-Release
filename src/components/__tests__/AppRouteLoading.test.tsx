// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouteLoading } from '../AppRouteLoading';
import { APPENDO_LOGO_SRC } from '../AppEndLogo';
import { bootQueryKeys } from '../../shared/api/queries/boot';
import type { AppBootResponse } from '../../shared/api/contracts/boot/types';
const VERTICAL_PRODUCT_PACKAGE_ID = 'private-vertical';
import { PORTAL_BRAND_CACHE_KEY } from '../../shared/lib/portalBrandCache';

function renderLoading(ui: React.ReactElement, boot?: Partial<AppBootResponse>) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  if (boot) {
    queryClient.setQueryData(bootQueryKeys.active, boot);
  }
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

describe('AppRouteLoading portal brand', () => {
  beforeAll(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.removeAttribute('data-loading-identity');
  });

  it('uses the themed wordmark stage when logoSrc is the built-in mask URL', () => {
    renderLoading(<AppRouteLoading logoSrc={APPENDO_LOGO_SRC} />);

    expect(document.querySelector('.app-route-loading__logo-stage--appendo')).toBeInTheDocument();
    expect(document.querySelector('.appendo-logo-themed')).toBeInTheDocument();
    expect(document.querySelector('img.app-route-loading__logo')).not.toBeInTheDocument();
  });

  it('shows the AppEnd mark in the embedded loader on Studio routes', () => {
    window.history.replaceState({}, '', '/us/studio/server-functions');
    document.documentElement.setAttribute('data-portal-route', 'studio');
    try {
      renderLoading(<AppRouteLoading variant="embedded" />);
      expect(document.querySelector('.appendo-logo-themed')).toBeInTheDocument();
    } finally {
      document.documentElement.removeAttribute('data-portal-route');
    }
  });

  it('renders the portal logo when logoSrc is provided', () => {
    renderLoading(
      <AppRouteLoading
        logoSrc="/assets/workspace/portals/shop/logo.png"
        logoAlt="Harbor"
      />,
    );

    const logo = screen.getByAltText('Harbor');
    expect(logo).toHaveAttribute('src', '/assets/workspace/portals/shop/logo.png');
    expect(document.querySelector('.appendo-logo-themed')).not.toBeInTheDocument();
  });

  it('uses the cached portal logo when props are omitted', () => {
    window.history.replaceState({}, '', '/us/shop/home');
    localStorage.setItem(PORTAL_BRAND_CACHE_KEY, JSON.stringify({
      shop: {
        logoUrl: '/assets/workspace/portals/shop/logo.png',
        title: 'Harbor',
      },
    }));

    renderLoading(<AppRouteLoading />);

    expect(screen.getByAltText('Loading')).toHaveAttribute(
      'src',
      '/assets/workspace/portals/shop/logo.png',
    );
  });

  it('uses the bundled private-vertical mark on first paint when cache is empty', () => {
    window.history.replaceState({}, '', '/iq/private-vertical/self-registration-shabab');

    // The private-vertical loading identity applies only when the package is enabled on boot.
    renderLoading(<AppRouteLoading />, {
      enabledPackages: [VERTICAL_PRODUCT_PACKAGE_ID],
      runtimeConfig: { shells: [] } as unknown as AppBootResponse['runtimeConfig'],
    });

    expect(screen.getByAltText('Loading')).toHaveAttribute(
      'src',
      '/assets/private-vertical/mark-blue.png',
    );
    expect(document.documentElement.getAttribute('data-loading-identity')).toBe('private-vertical');
  });

  it('shows a custom logo on the embedded variant', () => {
    renderLoading(
      <AppRouteLoading
        variant="embedded"
        logoSrc="/assets/workspace/portals/shop/logo.png"
      />,
    );

    expect(document.querySelector('.app-route-loading__logo')).toHaveAttribute(
      'src',
      '/assets/workspace/portals/shop/logo.png',
    );
  });
});
