// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

vi.mock('../../../../components/AppRouteLoading', () => ({ AppRouteLoading: () => <div>loading</div> }));
const readiness = vi.hoisted(() => ({ ready: false }));
vi.mock('../useFormattedRevealReady', () => ({ useFormattedRevealReady: () => readiness.ready }));

import { ShellFormattedReveal } from '../ShellFormattedReveal';

describe('ShellFormattedReveal under the boot splash', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    readiness.ready = false;
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const show = (hidden: boolean) => {
    const onRevealed = vi.fn();
    const tree = () => (
      <ShellFormattedReveal resetKey="shell" cover="fullscreen" onRevealed={onRevealed} isHiddenByOuterCover={() => hidden}>
        <p>page</p>
      </ShellFormattedReveal>
    );
    const view = render(tree());
    expect(screen.getByTestId('shell-formatted-reveal-cover')).toBeTruthy();
    readiness.ready = true;
    act(() => view.rerender(tree()));
    return onRevealed;
  };

  it('reveals at once, without a crossfade nobody sees', () => {
    const onRevealed = show(true);
    expect(screen.queryByTestId('shell-formatted-reveal-cover')).toBeNull();
    expect(document.querySelector('.shell-formatted-reveal__content--ready')).toBeNull();
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });

  it('still crossfades when the cover is what the user sees', () => {
    const onRevealed = show(false);
    expect(screen.getByTestId('shell-formatted-reveal-cover')).toBeTruthy();
    expect(onRevealed).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(400); });
    expect(screen.queryByTestId('shell-formatted-reveal-cover')).toBeNull();
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });
});
