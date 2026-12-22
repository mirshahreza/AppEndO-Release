/**
 * @vitest-environment jsdom
 */
import React, { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useFeedbackFabHidden, useReportFeedbackToolbarEntry } from '../hooks/feedbackFabVisibility';

const Fab = ({ enabled = true }: { enabled?: boolean }) => (
  <output>{useFeedbackFabHidden(enabled, 'users') ? 'hidden' : 'shown'}</output>
);

const Toolbar = ({ onScreen }: { onScreen: boolean }) => {
  const ref = useRef<HTMLDivElement>(null);
  useReportFeedbackToolbarEntry(ref, true);
  return (
    <div
      ref={(node) => {
        ref.current = node;
        if (node) node.getClientRects = () => (onScreen ? [{}] : []) as unknown as DOMRectList;
      }}
    />
  );
};

const scrollTo = (element: HTMLElement, top: number, height = window.innerHeight) => act(() => {
  Object.defineProperty(element, 'clientHeight', { configurable: true, value: height });
  element.scrollTop = top;
  element.dispatchEvent(new Event('scroll'));
});

const state = () => screen.getByRole('status').textContent;

describe('feedback floating button on phones', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class {
      private readonly callback: () => void;
      constructor(callback: () => void) { this.callback = callback; }
      observe() { this.callback(); }
      disconnect() {}
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('steps aside while the page toolbar shows its own entry', () => {
    const view = render(<><Fab /><Toolbar onScreen /></>);
    expect(state()).toBe('hidden');
    view.rerender(<Fab />);
    expect(state()).toBe('shown');
  });

  it('stays when the toolbar entry is not on screen', () => {
    render(<><Fab /><Toolbar onScreen={false} /></>);
    expect(state()).toBe('shown');
  });

  it('hides on scroll down and returns on scroll up', () => {
    render(<><Fab /><main data-testid="page" /></>);
    const page = screen.getByTestId('page');
    scrollTo(page, 200);
    expect(state()).toBe('hidden');
    scrollTo(page, 120);
    expect(state()).toBe('shown');
  });

  it('ignores a small scroller and other screen sizes', () => {
    const view = render(<><Fab /><main data-testid="page" /></>);
    scrollTo(screen.getByTestId('page'), 200, 80);
    expect(state()).toBe('shown');
    view.rerender(<><Fab enabled={false} /><main data-testid="page" /></>);
    scrollTo(screen.getByTestId('page'), 400);
    expect(state()).toBe('shown');
  });
});
