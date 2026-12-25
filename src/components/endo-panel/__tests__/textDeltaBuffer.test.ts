// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTextDeltaBuffer } from '../textDeltaBuffer';

describe('createTextDeltaBuffer (#326)', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] }));
  afterEach(() => vi.useRealTimers());

  it('hands over many pieces once per frame, in order', () => {
    const apply = vi.fn();
    const buffer = createTextDeltaBuffer(apply);
    for (const piece of ['a', 'b', 'c']) buffer.push(piece);
    expect(apply).not.toHaveBeenCalled();
    vi.advanceTimersToNextFrame();
    buffer.push('d');
    vi.advanceTimersToNextFrame();
    expect(apply.mock.calls).toEqual([['abc'], ['d']]);
  });

  it('flushes at once, and the cancelled frame adds nothing', () => {
    const apply = vi.fn();
    const buffer = createTextDeltaBuffer(apply);
    buffer.push('a');
    buffer.flush();
    vi.advanceTimersToNextFrame();
    buffer.flush();
    expect(apply.mock.calls).toEqual([['a']]);
  });
});
