// @vitest-environment jsdom

import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { renderWithQueryClient as render } from '../../../test-support/renderWithProviders';
import '@testing-library/jest-dom/vitest';

const ensurePackageUiRuntime = vi.fn(async () => undefined);

vi.mock('../PlatformConfigProvider', () => ({
  usePlatformConfig: () => ({ config: { pageModules: [] }, version: 'test-runtime-1' }),
}));

vi.mock('../../../core/packages/ensurePackageUiRuntime', () => ({
  ensurePackageUiRuntime: () => ensurePackageUiRuntime(),
}));

import { PackagePageModule } from '../PackagePageModule';

describe('PackagePageModule', () => {
  beforeEach(() => {
    ensurePackageUiRuntime.mockClear();
  });

  it('loads package UI runtime before importing the page module', async () => {
    render(<PackagePageModule loaderRef="shop:shop-site-home" />);

    await waitFor(() => {
      expect(ensurePackageUiRuntime).toHaveBeenCalledTimes(1);
    });
  });
});
