import { describe, expect, it } from 'vitest';
import { gnuTar } from '../src/artifact';

describe('gnuTar (reproducible release archive)', () => {
  it('uses plain tar off Windows', () => {
    expect(gnuTar({ PATH: '/usr/bin' }, 'linux').cmd).toBe('tar');
    expect(gnuTar({ PATH: '/usr/bin' }, 'linux').args).toEqual([]);
  });

  it('uses the GNU tar of Git for Windows with --force-local and its usr/bin on PATH', () => {
    const tarExe = 'D:\\Tools\\Git\\usr\\bin\\tar.exe';
    const r = gnuTar({ APPENDO_TAR: tarExe, Path: 'C:\\Windows\\system32' }, 'win32', (p) => p === tarExe);
    expect(r.cmd).toBe(tarExe);
    expect(r.args).toEqual(['--force-local']);
    expect(r.env.Path?.startsWith('D:\\Tools\\Git\\usr\\bin')).toBe(true);
  });

  it('says what to install when no GNU tar is found on Windows', () => {
    expect(() => gnuTar({}, 'win32', () => false)).toThrow(/GNU tar not found/);
  });
});
