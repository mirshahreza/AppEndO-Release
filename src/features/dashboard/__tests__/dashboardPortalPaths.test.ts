import { describe, expect, it } from 'vitest';
import { resolveStudioRelativeHref } from '../../../shared/lib/studioRelativeHref';
import type { PlatformRuntimeConfig } from '../../../shared/api/contracts/platform/types';

// Home widgets build their links from Studio route bindings (e.g. `/iq/studio/my-inbox`) and
// then rebase them on the active portal. On a product home (/iq/private-vertical) no link may point
// into /studio (#477, rule ui.product.no-studio-navigation).
const config: PlatformRuntimeConfig = {
  mounts: [
    {
      id: 'studio',
      pathPrefix: '/studio',
      name: 'Studio',
      enabled: true,
      defaultRoute: '/studio',
      designerRoutePropagation: 'none',
      authProfile: { requireAuth: true },
    },
  ],
  shells: [
    {
      shellKey: 'private-vertical',
      name: 'private-vertical',
      entry: 'core:AdminLayout',
      surface: 'studio',
      enabled: true,
    },
  ],
  shellRules: [],
  pageModules: [],
  bindings: [],
  navigations: [],
  version: 'v1',
};

const widgetPaths = [
  '/iq/studio/my-inbox?kind=feedback',
  '/iq/studio/my-inbox',
  '/iq/studio/feedback',
  '/iq/studio/insights/operations',
  '/iq/studio/scheduled-tasks',
  '/iq/studio/cache',
];

describe('dashboard widget links follow the active portal', () => {
  it('keeps product home links inside the product portal', () => {
    for (const path of widgetPaths) {
      const href = resolveStudioRelativeHref('/iq/private-vertical', path, { config, mountId: 'iq' });
      expect(href).toBe(path.replace('/iq/studio/', '/iq/private-vertical/'));
    }
  });

  it('leaves Studio home links unchanged', () => {
    for (const path of widgetPaths) {
      expect(resolveStudioRelativeHref('/iq/studio', path, { config, mountId: 'iq' })).toBe(path);
    }
  });
});
