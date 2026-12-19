import { describe, expect, it } from 'vitest';
import { shouldServeSpaIndexHtmlForPath } from '../requestPaths';

describe('shouldServeSpaIndexHtmlForPath', () => {
  it('serves index for client routes', () => {
    expect(shouldServeSpaIndexHtmlForPath('/iq/private-vertical/members-all')).toBe(true);
    expect(shouldServeSpaIndexHtmlForPath('/')).toBe(true);
  });

  it('returns 404 paths for missing hashed bundles', () => {
    expect(shouldServeSpaIndexHtmlForPath('/assets/index-DVOevrs_.js')).toBe(false);
    expect(shouldServeSpaIndexHtmlForPath('/assets/react-vendor-DeloA65R.js')).toBe(false);
    expect(shouldServeSpaIndexHtmlForPath('/fonts/dancing-script-latin-700-normal.woff2')).toBe(false);
  });

  it('does not SPA-fallback API or PWA runtime', () => {
    expect(shouldServeSpaIndexHtmlForPath('/api/boot')).toBe(false);
    expect(shouldServeSpaIndexHtmlForPath('/manifest.webmanifest')).toBe(false);
    expect(shouldServeSpaIndexHtmlForPath('/sw.js')).toBe(false);
    expect(shouldServeSpaIndexHtmlForPath('/workbox-835c8c05.js')).toBe(false);
  });
});