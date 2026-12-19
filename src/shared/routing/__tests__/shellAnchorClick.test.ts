import { describe, expect, it } from 'vitest';

import { shouldDeferShellAnchorNavigationToBrowser } from '../shellAnchorClick';

const base = {
  defaultPrevented: false,
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
};

describe('shouldDeferShellAnchorNavigationToBrowser', () => {
  it('defers for modified primary clicks', () => {
    expect(shouldDeferShellAnchorNavigationToBrowser({ ...base, ctrlKey: true })).toBe(true);
    expect(shouldDeferShellAnchorNavigationToBrowser({ ...base, metaKey: true })).toBe(true);
    expect(shouldDeferShellAnchorNavigationToBrowser({ ...base, shiftKey: true })).toBe(true);
    expect(shouldDeferShellAnchorNavigationToBrowser({ ...base, altKey: true })).toBe(true);
    expect(shouldDeferShellAnchorNavigationToBrowser({ ...base, button: 1 })).toBe(true);
  });

  it('allows SPA handling for plain primary click', () => {
    expect(shouldDeferShellAnchorNavigationToBrowser(base)).toBe(false);
    expect(shouldDeferShellAnchorNavigationToBrowser({ ...base, defaultPrevented: true })).toBe(true);
  });
});