import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { brandPathnameForLocation, guessPortalSegmentFromPathname } from '../portalBrandCache';

const loc = (pathname: string, search = '') => ({ pathname, search });

describe('login brands the portal the user came from (#318)', () => {
  it('uses the relative return path on /login', () => {
    expect(brandPathnameForLocation(loc('/login', '?return=%2Fiq%2Fprivate-vertical%2F'))).toBe('/iq/private-vertical/');
    expect(guessPortalSegmentFromPathname(brandPathnameForLocation(loc('/login', '?return=/iq/private-vertical/members?x=1')))).toBe('private-vertical');
  });

  it('ignores a missing, absolute or protocol-relative return', () => {
    expect(brandPathnameForLocation(loc('/login'))).toBe('/login');
    expect(brandPathnameForLocation(loc('/login', '?return=https://evil.example/'))).toBe('/login');
    expect(brandPathnameForLocation(loc('/login', '?return=//evil.example/x'))).toBe('/login');
  });

  it('keeps the real path everywhere else', () => {
    expect(brandPathnameForLocation(loc('/iq/private-vertical/members', '?return=/us/studio'))).toBe('/iq/private-vertical/members');
  });

  it('index.html sets the same boot path before the splash scripts run', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '../../../../index.html'), 'utf8');
    const script = /<script>\s*(\/\* Boot path:[\s\S]*?)<\/script>/.exec(html)?.[1];
    expect(script).toBeTruthy();
    const run = (pathname: string, search: string) => {
      const window: Record<string, unknown> = {};
      vm.runInNewContext(script as string, { window, location: { pathname, search }, URLSearchParams });
      return window.__appendoBootPath;
    };
    expect(run('/login', '?return=%2Fiq%2Fprivate-vertical%2F')).toBe('/iq/private-vertical/');
    expect(run('/login', '?return=//evil.example/')).toBe('/login');
    expect(run('/ir/home', '')).toBe('/ir/home');
    expect(html.indexOf('/* Boot path:')).toBeLessThan(html.indexOf('/* First paint — portal logo'));
    expect(html.match(/var path = window\.__appendoBootPath \|\| location\.pathname;/g)).toHaveLength(3);
  });
});
