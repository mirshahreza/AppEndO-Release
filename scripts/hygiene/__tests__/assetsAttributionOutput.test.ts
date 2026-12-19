import { describe, expect, it } from 'vitest';
import { stableAssetsAttributionJson } from '../../assetsAttributionOutput';

const manifest = (generatedAt: string, ids: string[]) => ({ version: 1, generatedAt, entries: ids.map((id) => ({ id })) });

describe('codegen:assets-attribution output', () => {
  it('keeps the file as is when only generatedAt would change', () => {
    const previous = `${JSON.stringify(manifest('2026-11-29T19:53:03.938Z', ['lucide']), null, 2)}\n`;
    expect(stableAssetsAttributionJson(manifest('2026-12-06T10:00:00.000Z', ['lucide']), previous)).toBe(previous);
  });

  it('writes the new generatedAt when the entries change', () => {
    const previous = `${JSON.stringify(manifest('2026-11-29T19:53:03.938Z', ['lucide']), null, 2)}\n`;
    const next = stableAssetsAttributionJson(manifest('2026-12-06T10:00:00.000Z', ['lucide', 'fonts']), previous);
    expect(JSON.parse(next).generatedAt).toBe('2026-12-06T10:00:00.000Z');
  });

  it('writes a fresh file when there is none', () => {
    expect(JSON.parse(stableAssetsAttributionJson(manifest('x', []), null)).generatedAt).toBe('x');
  });
});