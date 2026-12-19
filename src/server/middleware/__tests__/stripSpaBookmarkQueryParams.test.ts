import { describe, expect, it, vi } from 'vitest';
import { stripSpaBookmarkQueryParamsMiddleware } from '../stripSpaBookmarkQueryParams';

describe('stripSpaBookmarkQueryParamsMiddleware', () => {
  it('redirects members-all URLs that carry dashboard query params', () => {
    const redirect = vi.fn();
    const next = vi.fn();
    const req = {
      method: 'GET',
      originalUrl: '/iq/private-vertical/members-all?dc_tab=people&c=1',
      url: '/iq/private-vertical/members-all?dc_tab=people&c=1',
    } as const;

    stripSpaBookmarkQueryParamsMiddleware(
      req as never,
      { redirect } as never,
      next,
    );

    expect(redirect).toHaveBeenCalledWith(302, '/iq/private-vertical/members-all?c=1');
    expect(next).not.toHaveBeenCalled();
  });

  it('passes through when no dashboard params', () => {
    const redirect = vi.fn();
    const next = vi.fn();
    const req = {
      method: 'GET',
      originalUrl: '/iq/private-vertical/members-all?c=1',
      url: '/iq/private-vertical/members-all?c=1',
    } as const;

    stripSpaBookmarkQueryParamsMiddleware(
      req as never,
      { redirect } as never,
      next,
    );

    expect(next).toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
});