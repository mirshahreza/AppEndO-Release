import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fetchDesignerHydrationData,
  hydrationDataApiTimeoutKey,
  hydrationResultsHaveRetryableListErrors,
} from '../designerPreviewHydration';
import { __resetHydrationCacheForTests } from '../designerPreviewHydrationCache';
import type { PreviewDataSourceHydrationTarget } from '../bindingDynamicActionsCodegen';

const gridTarget: PreviewDataSourceHydrationTarget = {
  dataSourceId: 'orders',
  dataVar: 'gridData_orders',
  endpoint: '/api/orders',
  responseMapping: { arrayPath: 'data' },
};

describe('published shell hydration 504', () => {
  afterEach(() => {
    __resetHydrationCacheForTests();
    vi.unstubAllGlobals();
  });

  it('marks a 504 list failure so the shell does not refetch it', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      success: false,
      error: 'Data API execution timed out.',
    }), { status: 504, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const results = await fetchDesignerHydrationData([gridTarget], {}, {
      allowFixtureFallback: false,
      bypassCache: true,
    });

    expect(results[`error_${gridTarget.dataVar}`]).toBe(true);
    expect(results[hydrationDataApiTimeoutKey(gridTarget.dataVar)]).toBe(true);
    expect(hydrationResultsHaveRetryableListErrors(results, [gridTarget])).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});