import { beforeEach, describe, expect, it, vi } from 'vitest';

/** #321 wave 3a — a product catalog counts only while its package is installed and enabled. */

const listCatalogs = vi.fn();
const isPluginRuntimeEnabled = vi.fn();

vi.mock('../../../domain/api-catalog/apiCatalogRepository', () => ({
  apiCatalogRepository: { listCatalogs: () => listCatalogs() },
}));
vi.mock('../../../domain/package-domain/installStateRepository', () => ({
  isPluginRuntimeEnabled: (packageId: string) => isPluginRuntimeEnabled(packageId),
}));

const { loadCatalogStateFromStore } = await import('../operationExecutor');

const row = (id: string, attached: boolean, packageId: string | null) => ({ id, attached, packageId });

describe('product catalog visibility', () => {
  beforeEach(() => {
    listCatalogs.mockReset();
    isPluginRuntimeEnabled.mockReset();
  });

  it('hides the private-vertical catalog while the private-vertical package is not installed', async () => {
    listCatalogs.mockResolvedValue([row('core', true, null), row('private-vertical', true, 'private-vertical')]);
    isPluginRuntimeEnabled.mockReturnValue(false);
    const state = await loadCatalogStateFromStore(true);
    expect([...state.attachedCatalogIds]).toEqual(['core', 'runtime']);
    expect(isPluginRuntimeEnabled).toHaveBeenCalledWith('private-vertical');
  });

  it('shows it once the package is installed, unless an admin detached it', async () => {
    isPluginRuntimeEnabled.mockReturnValue(true);
    listCatalogs.mockResolvedValue([row('core', true, null), row('private-vertical', true, 'private-vertical')]);
    expect([...(await loadCatalogStateFromStore(true)).attachedCatalogIds]).toEqual(['core', 'private-vertical', 'runtime']);

    listCatalogs.mockResolvedValue([row('core', true, null), row('private-vertical', false, 'private-vertical')]);
    expect([...(await loadCatalogStateFromStore(true)).attachedCatalogIds]).toEqual(['core', 'runtime']);
  });

  it('decides each product catalog by its own package (optional-product apart from private-vertical)', async () => {
    listCatalogs.mockResolvedValue([row('core', true, null), row('private-vertical', true, 'private-vertical'), row('optional-product', true, 'optional-product')]);
    isPluginRuntimeEnabled.mockImplementation((packageId: string) => packageId === 'optional-product');
    expect([...(await loadCatalogStateFromStore(true)).attachedCatalogIds]).toEqual(['core', 'optional-product', 'runtime']);
  });

  it('always attaches the runtime catalog, which has no catalog row (#31)', async () => {
    listCatalogs.mockResolvedValue([row('core', false, null)]);
    expect([...(await loadCatalogStateFromStore(true)).attachedCatalogIds]).toEqual(['runtime']);
  });
});
