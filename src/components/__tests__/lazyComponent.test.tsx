// @vitest-environment jsdom
import React, { useEffect } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LazyBoundary, lazyComponent } from '../lazyComponent';

class Boundary extends React.Component<{ children: React.ReactNode }, { message: string }> {
  state = { message: '' };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }

  render() {
    return this.state.message ? <p>failed: {this.state.message}</p> : this.props.children;
  }
}

describe('lazyComponent', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows the fallback, then the page as soon as its code is here, without the 300 ms React waits', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    let arrive: (component: React.FC<{ name: string }>) => void = () => undefined;
    const Page = lazyComponent<{ name: string }>(() => new Promise((resolve) => { arrive = resolve; }));
    render(<LazyBoundary fallback={<p>loading</p>}><Page name="users" /></LazyBoundary>);
    expect(screen.getByText('loading')).toBeTruthy();
    await act(async () => { arrive(({ name }) => <p>page {name}</p>); });
    expect(screen.getByText('page users')).toBeTruthy();
    expect(screen.queryByText('loading')).toBeNull();
  });

  it('draws a component loaded before at once and does not load it again', async () => {
    const load = vi.fn(async () => (() => <p>page</p>) as React.FC);
    const Page = lazyComponent(load);
    const tree = () => <LazyBoundary fallback={<p>loading</p>}><Page /></LazyBoundary>;
    const first = render(tree());
    await act(async () => undefined);
    first.unmount();
    render(tree());
    expect(screen.getByText('page')).toBeTruthy();
    expect(screen.queryByText('loading')).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('mounts the children of a lazy provider once', async () => {
    const mounted = vi.fn();
    const Child = () => {
      useEffect(() => { mounted(); }, []);
      return <p>child</p>;
    };
    const Provider = lazyComponent<{ children: React.ReactNode }>(async () => ({ children }) => <section>{children}</section>);
    render(<LazyBoundary fallback={<p>loading</p>}><Provider><Child /></Provider></LazyBoundary>);
    expect(mounted).not.toHaveBeenCalled();
    await act(async () => undefined);
    expect(screen.getByText('child')).toBeTruthy();
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('fails instead of loading forever when the module lacks the component', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Page = lazyComponent(async () => undefined as unknown as React.FC);
    render(<Boundary><LazyBoundary fallback={<p>loading</p>}><Page /></LazyBoundary></Boundary>);
    await act(async () => undefined);
    expect(screen.queryByText('loading')).toBeNull();
    expect(screen.getByText(/^failed: Lazy component was not found/)).toBeTruthy();
  });

  it('hands a load error to the error boundary and tries again on the next mount', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const load = vi.fn<() => Promise<React.FC>>()
      .mockRejectedValueOnce(new Error('chunk missing'))
      .mockResolvedValueOnce(() => <p>page</p>);
    const Page = lazyComponent(load);
    const tree = () => <Boundary><LazyBoundary fallback={<p>loading</p>}><Page /></LazyBoundary></Boundary>;
    const first = render(tree());
    await act(async () => undefined);
    expect(screen.getByText('failed: chunk missing')).toBeTruthy();
    first.unmount();
    render(tree());
    await act(async () => undefined);
    expect(screen.getByText('page')).toBeTruthy();
  });
});
