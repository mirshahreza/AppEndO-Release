import { describe, expect, it, vi } from 'vitest';

let finishReload: () => void = () => undefined;
vi.mock('../../package-runtime/packageApiCatalogLifecycle.service', () => ({
  reloadAllInstalledPackageApiCatalogOperations: () => new Promise<void>((resolve) => { finishReload = resolve; }),
}));

describe('awaitBuiltInOperationsRegistered', () => {
  it('waits for the operations of installed packages (#262)', async () => {
    const { awaitBuiltInOperationsRegistered } = await import('../builtInOperations');
    let done = false;
    const waiting = awaitBuiltInOperationsRegistered().then(() => { done = true; });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(done).toBe(false);
    finishReload();
    await waiting;
    expect(done).toBe(true);
  });
});
