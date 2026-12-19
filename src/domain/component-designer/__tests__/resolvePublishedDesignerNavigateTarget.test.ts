import { describe, expect, it, beforeEach } from 'vitest';
import { bootstrapCultureRegistry } from '../../../core/culture/CultureRegistry';
import {
  resolveProductPortalScopedTarget,
  resolvePublishedDesignerNavigateTarget,
} from '../resolvePublishedDesignerNavigateTarget';

describe('resolvePublishedDesignerNavigateTarget', () => {
  beforeEach(() => {
    bootstrapCultureRegistry(['us', 'ir', 'iq']);
  });

  it('prepends culture when navigating from a culture-prefixed URL', () => {
    expect(resolvePublishedDesignerNavigateTarget(
      '/studio/shop/contents',
      '/us/studio/shop/contents/edit/1',
      '/us',
    )).toBe('/us/studio/shop/contents');
  });

  it('keeps bare studio paths on the studio mount', () => {
    expect(resolvePublishedDesignerNavigateTarget(
      '/studio/shop/contents',
      '/studio/shop/contents/edit/1',
      '/studio',
    )).toBe('/studio/shop/contents');
  });

  it('does not double-prefix culture targets', () => {
    expect(resolvePublishedDesignerNavigateTarget(
      '/us/studio/shop/contents',
      '/us/studio/shop/contents/edit/1',
      '/us',
    )).toBe('/us/studio/shop/contents');
  });

  it('uses default culture when pathname has a mistyped culture prefix', () => {
    expect(resolvePublishedDesignerNavigateTarget(
      '/studio/shop/contents',
      '/ui/studio/shop/contents/edit/1',
      null,
    )).toBe('/us/studio/shop/contents');
  });

  it('resolves ~/ targets inside the current portal', () => {
    expect(resolvePublishedDesignerNavigateTarget('~/poll/polls/edit/2', '/iq/private-vertical/poll/polls', '/iq'))
      .toBe('/iq/private-vertical/poll/polls/edit/2');
    expect(resolvePublishedDesignerNavigateTarget('~/shop/contents', '/us/studio/shop/contents/edit/1', '/us'))
      .toBe('/us/studio/shop/contents');
    expect(resolvePublishedDesignerNavigateTarget('~/shop/contents', '/studio/shop/settings', '/studio'))
      .toBe('/studio/shop/contents');
  });

  it('never navigates from a product portal into the studio app', () => {
    expect(resolvePublishedDesignerNavigateTarget('/studio/poll/polls/edit/2', '/iq/private-vertical/poll/polls', '/iq'))
      .toBe('/iq/private-vertical/poll/polls/edit/2');
    expect(resolvePublishedDesignerNavigateTarget('/iq/studio/shop/contents', '/iq/private-vertical/shop/contents/edit/3', '/iq'))
      .toBe('/iq/private-vertical/shop/contents');
    expect(resolvePublishedDesignerNavigateTarget('/studio', '/us/private-vertical/shop/contents', '/us'))
      .toBe('/us/private-vertical');
  });

  it('keeps studio targets inside the studio app', () => {
    expect(resolveProductPortalScopedTarget('/studio/shop/contents', '/us/studio/shop/settings')).toBeNull();
    expect(resolveProductPortalScopedTarget('/api/shop/contents', '/iq/private-vertical/shop/contents')).toBeNull();
  });
});
