// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { CultureProvider } from '../../../core/culture/CultureContext';
import { bootstrapCultureRegistry } from '../../../core/culture/CultureRegistry';
import type { ReleaseInfoPayload } from '../../../shared/api/contracts/releaseInfo/types';
import { AboutReleaseInfoPanel } from '../AboutReleaseInfoPanel';

const info: ReleaseInfoPayload = {
  success: true,
  releaseTag: 'release/v0.0.26',
  platformVersion: '0.0.26',
  verticalProductPackageVersion: '0.3.34',
  standardsVersion: '1.70.82',
  buildDateUtc: '2026-11-24T06:00:00.000Z',
  commitSha: 'abcdef1234',
};

const renderPanel = (product: boolean, payload = info) => render(
  <CultureProvider cultureId="us">
    <AboutReleaseInfoPanel info={payload} verticalProductReleaseContext={product} />
  </CultureProvider>,
);

describe('AboutReleaseInfoPanel', () => {
  beforeEach(() => bootstrapCultureRegistry());
  afterEach(() => cleanup());

  it('hides the platform name and the commit for an installed product', () => {
    renderPanel(true);
    expect(screen.getByText('Standards')).toBeInTheDocument();
    expect(screen.getByText('v1.70.82')).toBeInTheDocument();
    expect(screen.queryByText(/AppEndO/)).not.toBeInTheDocument();
    expect(screen.queryByText('Commit')).not.toBeInTheDocument();
    expect(screen.queryByText('abcdef12')).not.toBeInTheDocument();
  });

  it('keeps both on the platform itself', () => {
    renderPanel(false);
    expect(screen.getByText('AppEndO standards')).toBeInTheDocument();
    expect(screen.getByText('abcdef12')).toBeInTheDocument();
  });

  it('shows the product package only when there is one', () => {
    renderPanel(false);
    expect(screen.getByText('v0.3.34')).toBeInTheDocument();
    cleanup();
    renderPanel(false, { ...info, verticalProductPackageVersion: '' });
    expect(screen.queryByText('Product package')).not.toBeInTheDocument();
  });
});
