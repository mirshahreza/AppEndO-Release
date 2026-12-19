import { describe, expect, it } from 'vitest';
import { isDashboardHomePathname } from '../dashboardHomePath';

describe('isDashboardHomePathname', () => {
  it('matches studio home and not package member lists', () => {
    expect(isDashboardHomePathname('/iq/studio')).toBe(true);
    expect(isDashboardHomePathname('/us/studio/dashboard')).toBe(true);
    // appendo-package:private-vertical:start
    expect(isDashboardHomePathname('/iq/private-vertical')).toBe(true);
    // appendo-package:private-vertical:end
    expect(isDashboardHomePathname('/iq/shop/members-all')).toBe(false);
    expect(isDashboardHomePathname('/iq/studio/users')).toBe(false);
  });
});
