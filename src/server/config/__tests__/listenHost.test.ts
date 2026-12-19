import { describe, expect, it } from 'vitest';
import { defaultRuntimeListenHost, resolveListenHost } from '../listenHost';

describe('resolveListenHost (SEC-3-2)', () => {
  it('binds development to IPv4 loopback by default', () => {
    expect(resolveListenHost(defaultRuntimeListenHost(false), undefined)).toBe('127.0.0.1');
  });

  it('binds production dual-stack by default', () => {
    expect(resolveListenHost(defaultRuntimeListenHost(true), undefined)).toBe('::');
  });

  it('never uses 0.0.0.0 unless it is set explicitly', () => {
    expect(resolveListenHost('127.0.0.1', '')).toBe('127.0.0.1');
    expect(resolveListenHost('127.0.0.1', '   ')).toBe('127.0.0.1');
    expect(resolveListenHost('127.0.0.1', '0.0.0.0')).toBe('0.0.0.0');
  });

  it('accepts the other explicit overrides', () => {
    expect(resolveListenHost('::', '127.0.0.1')).toBe('127.0.0.1');
    expect(resolveListenHost('127.0.0.1', ' :: ')).toBe('::');
  });

  it('rejects an unknown value instead of guessing', () => {
    expect(() => resolveListenHost('127.0.0.1', 'localhost')).toThrow(/APPENDO_LISTEN_HOST/);
    expect(() => resolveListenHost('127.0.0.1', '192.168.1.5')).toThrow(/APPENDO_LISTEN_HOST/);
  });
});
