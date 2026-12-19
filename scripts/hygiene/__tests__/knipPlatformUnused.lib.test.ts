import { describe, expect, it } from 'vitest';
import {
  isPlatformSrc,
  listPlatformUnusedFiles,
  parseKnipJsonReport,
} from '../knipPlatformUnused.lib.mjs';

describe('parseKnipJsonReport', () => {
  it('parses trimmed stdout', () => {
    const report = parseKnipJsonReport({ stdout: '  {"files":["a.ts"]}\n', stderr: '', status: 1 });
    expect(report.files).toEqual(['a.ts']);
  });

  it('falls back to stderr when stdout is empty', () => {
    const report = parseKnipJsonReport({
      stdout: '',
      stderr: '{"files":[]}',
      status: 1,
    });
    expect(report.files).toEqual([]);
  });

  it('throws when both streams are empty', () => {
    expect(() => parseKnipJsonReport({ stdout: '', stderr: '', status: 2 })).toThrow(
      /did not return a JSON report/,
    );
  });

  it('throws when payload is not JSON', () => {
    expect(() =>
      parseKnipJsonReport({ stdout: 'not json', stderr: 'knip failed', status: 1 }),
    ).toThrow(/did not return a JSON report/);
  });
});

describe('isPlatformSrc', () => {
  const prefixes = ['src/domain/vertical/'];

  it('excludes vertical and component-designer paths', () => {
    expect(isPlatformSrc('src/domain/vertical/foo.ts', prefixes)).toBe(false);
    expect(isPlatformSrc('src/features/component-designer/x.ts', prefixes)).toBe(false);
    expect(isPlatformSrc('src/shared/lib/foo.ts', prefixes)).toBe(true);
  });
});

describe('listPlatformUnusedFiles', () => {
  it('filters and sorts platform files', () => {
    const files = listPlatformUnusedFiles(
      {
        files: ['src/shared/b.ts', 'src/domain/vertical/a.ts', 'src/features/a.ts'],
      },
      ['src/domain/vertical/'],
    );
    expect(files).toEqual(['src/features/a.ts', 'src/shared/b.ts']);
  });
});