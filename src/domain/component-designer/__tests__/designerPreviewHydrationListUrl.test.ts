import { describe, expect, it } from 'vitest';
import { resolveHydrationTargetUrl } from '../designerPreviewHydration';

describe('Designer list URL on the platform build (#111)', () => {
  it('builds the list URL from the query params (the vertical stub returns them as they are)', () => {
    const url = resolveHydrationTargetUrl(
      {
        dataSourceId: 'list',
        dataVar: 'gridData_list',
        endpoint: '/api/acme/records',
        urlParams: {},
        queryParams: { page: 'gridQuery.page', lang: 'static:ar' },
        resultShape: 'rows',
      },
      { gridQuery: { page: 2 } },
    );
    expect(url).toBe('/api/acme/records?page=2&lang=ar');
  });
});
