import { describe, expect, it } from 'vitest';
import { appendoConnectionName, parseAppendoConnectionName, resolveConnectionRole } from '../connectionName';

describe('appendoConnectionName', () => {
  it('uses the instance and role from the environment', () => {
    expect(appendoConnectionName(undefined, { APPENDO_INSTANCE: 'private-vertical-feat-x', APPENDO_CONNECTION_ROLE: 'dev' }, ['node', 'x']))
      .toBe('appendo:private-vertical-feat-x:dev');
  });

  it('falls back to appendo and a role from how the process was started', () => {
    expect(appendoConnectionName(undefined, {}, ['node', '/repo/scripts/vertical-etl/run.ts'])).toBe('appendo:appendo:script');
    expect(appendoConnectionName(undefined, { NODE_ENV: 'production' }, ['node', 'dist/server.cjs'])).toBe('appendo:appendo:app');
    expect(appendoConnectionName(undefined, {}, ['node', 'src/server/index.ts'])).toBe('appendo:appendo:dev');
  });

  it('treats the dev supervisor as dev, not as a one-off script', () => {
    expect(resolveConnectionRole({}, ['node', '/repo/scripts/dev/dev-supervisor.ts'])).toBe('dev');
  });

  it('cleans unsafe characters and keeps the name short', () => {
    const name = appendoConnectionName('worker lock', { APPENDO_INSTANCE: `x;drop ${'y'.repeat(80)}` }, ['node', 'a']);
    expect(name.startsWith('appendo:x-drop-')).toBe(true);
    expect(name.length).toBeLessThanOrEqual(63);
    expect(name).not.toMatch(/[; ]/);
  });

  it('parses a name back into instance and role', () => {
    expect(parseAppendoConnectionName('appendo:optional-product-feat:dev')).toEqual({ instance: 'optional-product-feat', role: 'dev' });
    expect(parseAppendoConnectionName('SQLCMD')).toBeNull();
  });
});
