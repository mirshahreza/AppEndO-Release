// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFixedDropUpMenuStyle } from '../AppSplitButton';

const Harness = ({ align }: { align?: 'start' | 'end' }) => {
  const anchorRef = useRef<HTMLDivElement>(null);
  const style = useFixedDropUpMenuStyle(true, anchorRef, { minWidth: 224, align });
  return (
    <div ref={anchorRef}>
      <div data-testid="menu" style={{ position: 'fixed', ...style }} />
    </div>
  );
};

const placeAnchor = (left: number, right: number) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    { left, right, top: 600, bottom: 620, width: right - left, height: 20, x: left, y: 600, toJSON: () => ({}) },
  );
};

describe('useFixedDropUpMenuStyle', () => {
  beforeEach(() => {
    vi.stubGlobal('innerWidth', 1000);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('pins the start edge to the left in LTR', () => {
    placeAnchor(300, 320);
    render(<div style={{ direction: 'ltr' }}><Harness /></div>);
    expect(screen.getByTestId('menu').style.left).toBe('300px');
    expect(screen.getByTestId('menu').style.right).toBe('');
  });

  it('pins the start edge to the right in RTL, so the menu opens into the panel', () => {
    placeAnchor(970, 990);
    render(<div style={{ direction: 'rtl' }}><Harness /></div>);
    expect(screen.getByTestId('menu').style.right).toBe('10px');
    expect(screen.getByTestId('menu').style.left).toBe('');
  });

  it('keeps the menu inside the viewport when the anchor sits at the far edge', () => {
    placeAnchor(20, 40);
    render(<div style={{ direction: 'ltr' }}><Harness align="end" /></div>);
    // 1000 - 224 - 8: the 224px menu starts 8px from the left edge.
    expect(screen.getByTestId('menu').style.right).toBe('768px');
  });
});
