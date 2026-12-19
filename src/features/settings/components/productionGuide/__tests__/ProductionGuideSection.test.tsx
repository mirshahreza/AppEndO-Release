// @vitest-environment jsdom

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import type { ApiExposureStatus } from '../../../../../shared/api/queries/apiExposureStatus';
import { ProductionGuideSection } from '../ProductionGuideSection';
import usBundle from '../../../../../core/system-extensions/culture-packs/us/bundle';
import irBundle from '../../../../../core/system-extensions/culture-packs/ir/bundle';
import iqBundle from '../../../../../core/system-extensions/culture-packs/iq/bundle';

const status: { current: ApiExposureStatus } = {
  current: {
    verdict: 'proxy-ok',
    request: {
      peerAddress: '127.0.0.1',
      viaTrustedProxy: true,
      forwardedForPresent: true,
      realIpPresent: true,
      clientIp: '198.51.100.7',
      clientIpTrusted: false,
    },
    settings: {
      mode: 'enforce',
      unknownIpLimitMultiplier: 20,
      groups: [{ group: 'auth-login', limit: 20, windowSeconds: 60, mode: 'enforce' }],
      ruleOverrideCount: 0,
      trustedProxies: ['127.0.0.1', '::1'],
      trustedIpCount: 0,
      apiKeyCount: 0,
    },
  },
};

vi.mock('../../../../../shared/api/queries/apiExposureStatus', () => ({
  useApiExposureStatusQuery: () => ({
    data: status.current,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

const renderSection = (cultureId: 'us') => render(
  <CultureProvider cultureId={cultureId} translationBundleSource="embedded">
    <ProductionGuideSection />
  </CultureProvider>,
);

describe('Settings → Production guide', () => {
  afterEach(() => cleanup());

  it('shows the live verdict, client IP, nginx steps and limits', () => {
    renderSection('us');
    expect(screen.getByText('nginx forwards the client IP')).toBeTruthy();
    expect(screen.getByText('198.51.100.7')).toBeTruthy();
    expect(screen.getByText('Set up nginx on production')).toBeTruthy();
    expect(screen.getByText(/limit_req_zone \$appendo_api_strict_key/)).toBeTruthy();
    expect(screen.getByText('auth-login')).toBeTruthy();
    expect(screen.queryByText(/settings\.forms\.productionGuide\./)).toBeNull();
  });

  it('warns when the local proxy sends no client IP', () => {
    status.current = { ...status.current, verdict: 'proxy-no-ip', request: { ...status.current.request, clientIp: null } };
    renderSection('us');
    expect(screen.getByText('Client IP is missing')).toBeTruthy();
  });

  it('has Persian and Arabic copy for every key', () => {
    const keys = Object.keys(usBundle).filter((key) => key.startsWith('settings.forms.productionGuide.') || key.startsWith('settings.sections.production-guide'));
    expect(keys.length).toBeGreaterThan(40);
    for (const bundle of [irBundle, iqBundle]) {
      const untranslated = keys.filter((key) => !bundle[key] || bundle[key] === usBundle[key]);
      expect(untranslated).toEqual([]);
    }
  });
});
