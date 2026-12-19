import { describe, expect, it } from 'vitest';
import {
  buildVerticalAppManifest,
  REFERENCE_INVENTORY_VERTICAL_APP_SPEC,
} from '../../../../core/packages/testkit/verticalAppPackageBuilder';
import {
  buildRegistryFromManifest,
  verticalAppPagesAsUiRoutes,
} from '../registryBuilder';

describe('registryBuilder vertical-app pages', () => {
  it('maps capabilities.pages into object-registry uiRoutes', () => {
    const manifest = buildVerticalAppManifest(REFERENCE_INVENTORY_VERTICAL_APP_SPEC);
    const uiRoutes = verticalAppPagesAsUiRoutes(manifest);
    expect(uiRoutes.length).toBeGreaterThan(0);
    const samplePage = REFERENCE_INVENTORY_VERTICAL_APP_SPEC.pages?.[0]?.pageKey;
    expect(samplePage).toBeTruthy();
    expect(uiRoutes.some((route) => route.pageKey === samplePage)).toBe(true);

    const registry = buildRegistryFromManifest('inventory', manifest, '1.0.0', 'default');
    expect(registry.records.uiRoutes).toHaveLength(uiRoutes.length);
    expect(registry.records.uiRoutes.some((route) => route.pageKey === samplePage)).toBe(true);
  });
});
