import { beforeEach, describe, expect, it, vi } from 'vitest';

const activeProductPackages = vi.fn<() => string[] | null>(() => null);

vi.mock('../../../verticals/productComposition', () => ({
  activeProductPackages: () => activeProductPackages(),
}));

describe('builtInOperations product catalog lazy load (#787)', () => {
  beforeEach(() => {
    vi.resetModules();
    activeProductPackages.mockReturnValue(null);
  });

  it('does not register private-vertical/optional-product operations in the platform repository', async () => {
    const { awaitBuiltInOperationsRegistered } = await import('../builtInOperations');
    const { operationRegistry } = await import('../operationRegistry');
    operationRegistry.clearForTests();
    await awaitBuiltInOperationsRegistered();
    expect(operationRegistry.list().some((operation) => operation.id.startsWith('vertical.'))).toBe(false);
    expect(operationRegistry.list().some((operation) => operation.id.startsWith('optional-product.'))).toBe(false);
  });
});