// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissAppBootSplash, runAfterAppBootSplash } from '../dismissAppBootSplash';

describe('runAfterAppBootSplash', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('waits until the splash starts to leave, then runs once', () => {
    document.body.innerHTML = '<div id="app-boot-splash"></div>';
    const task = vi.fn();
    runAfterAppBootSplash(task);
    expect(task).not.toHaveBeenCalled();
    dismissAppBootSplash();
    dismissAppBootSplash();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('runs at once when no splash covers the page', () => {
    const task = vi.fn();
    runAfterAppBootSplash(task);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
