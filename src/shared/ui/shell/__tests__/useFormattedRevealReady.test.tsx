// @vitest-environment jsdom
import React, { useRef } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trackPendingRead } from '../../../api/pendingReads';
import { useFormattedRevealReady } from '../useFormattedRevealReady';

const Host: React.FC = () => {
  const root = useRef<HTMLDivElement>(null);
  const ready = useFormattedRevealReady('page', root, { minMs: 0 });
  return (
    <>
      <p data-testid="state">{ready ? 'ready' : 'waiting'}</p>
      <div ref={root} data-testid="root" />
    </>
  );
};

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const state = () => screen.getByTestId('state').textContent;

describe('useFormattedRevealReady', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('reveals a page that waits for nothing after a short quiet time', async () => {
    render(<Host />);
    await wait(30);
    expect(state()).toBe('waiting');
    await wait(70);
    expect(state()).toBe('ready');
  });

  it('keeps the longer quiet time while a read is running', async () => {
    let answer: () => void = () => undefined;
    void trackPendingRead(new Promise<void>((resolve) => { answer = resolve; }));
    render(<Host />);
    await wait(120);
    expect(state()).toBe('waiting');
    await wait(100);
    expect(state()).toBe('ready');
    answer();
  });

  it('starts over when the page still grows', async () => {
    render(<Host />);
    await wait(35);
    screen.getByTestId('root').append(document.createElement('table'));
    await wait(35);
    expect(state()).toBe('waiting');
    await wait(70);
    expect(state()).toBe('ready');
  });

  it('waits for a nested route loader', async () => {
    render(<Host />);
    const loader = document.createElement('div');
    loader.dataset.testid = 'app-route-loading';
    loader.dataset.variant = 'embedded';
    screen.getByTestId('root').append(loader);
    await wait(600);
    expect(state()).toBe('waiting');
    loader.remove();
    await wait(110);
    expect(state()).toBe('ready');
  });
});
