import { describe, expect, it } from 'vitest';
import {
  applyStudioRoutePatternsToUiRoutes,
  buildPackageUiRoutesForPageSeeds,
} from '../packageUiRoutesFromComponents';

describe('packageUiRoutesFromComponents', () => {
  it('uses the live Studio binding when packing a designer page', () => {
    const routes = buildPackageUiRoutesForPageSeeds({
      pageSeeds: [{
        id: 'draft-shop-contents-list',
        componentKey: 'general/shop-contents-list',
        label: 'Contents',
        exportBundle: {
          entry: 'ui/general/shop-contents-list.tsx',
          code: 'export default function Contents() { return null; }',
        },
      }],
    });
    expect(routes[0]).toMatchObject({
      pageKey: 'shop-contents-list',
      suggestedRoutePattern: 'general/shop-contents-list',
    });

    const withLive = applyStudioRoutePatternsToUiRoutes(routes, [{
      pageKey: 'shop-contents-list',
      mountId: 'studio',
      routePattern: 'shop/contents',
    }]);
    expect(withLive[0]?.suggestedRoutePattern).toBe('shop/contents');
  });
});
