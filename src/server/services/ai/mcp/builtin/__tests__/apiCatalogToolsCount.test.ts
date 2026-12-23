import { describe, expect, it, vi } from 'vitest';
import type { OperationExecutor } from '../../../../api-catalog/operationExecutor';
import { executeFindOperations, executeRunOperation } from '../apiCatalogTools';

const executorWith = (overrides: Partial<OperationExecutor>) => overrides as OperationExecutor;

describe('questions about a number', () => {
  it('says the total, so one page of rows is not taken for all records', async () => {
    const items = [{ id: 1 }, { id: 2 }];
    const executor = executorWith({
      run: vi.fn(async () => ({ ok: true as const, operationId: 'core.users.list', statusCode: 200, data: { items, totalCount: 100 }, truncated: true })),
    });
    const result = await executeRunOperation({ operationId: 'core.users.list' }, undefined, executor);
    expect(result.summary).toContain('100 record(s) match in total; 2 returned here.');
    expect(result.data).toMatchObject({ resultMeta: { totalCount: 100 } });
  });

  it('says the total is not known when a cut list has none', async () => {
    const executor = executorWith({
      run: vi.fn(async () => ({ ok: true as const, operationId: 'core.jobs.list', statusCode: 200, data: [{ id: 1 }], truncated: true })),
    });
    const result = await executeRunOperation({ operationId: 'core.jobs.list' }, undefined, executor);
    expect(result.summary).toContain('the total is not known');
  });

  it('raises a small limit to five matches', async () => {
    const findOperations = vi.fn(async () => []);
    await executeFindOperations({ query: 'count users', limit: 1 }, undefined, executorWith({ findOperations }));
    expect(findOperations).toHaveBeenCalledWith('count users', expect.anything(), 5);
  });
});
