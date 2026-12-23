import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { loadNavigationIconPack } from '../navigationIconPacks';

// The real entry opens about 20,000 files at once, more than Windows allows a process. The names
// still come from the installed package; only the drawings are left out.
vi.mock('@solar-icons/react/dynamic', () => {
  const entry = readFileSync('node_modules/@solar-icons/react/dist/icons/dynamic/index.mjs', 'utf8');
  const names = [...entry.matchAll(/as ([A-Z]\w*Icon)\b/g)].map((match) => match[1]);
  return Object.fromEntries(names.map((name) => [name, () => null]));
});

describe('navigationIconPacks', () => {
  it('loads iconify-backed Marketeq pack', async () => {
    const pack = await loadNavigationIconPack('marketeq');
    expect(pack.iconNames?.length).toBeGreaterThan(100);
    expect(pack.map.acorn).toBeDefined();
  });

  it('loads Solar pack', async () => {
    const pack = await loadNavigationIconPack('solar');
    expect(pack.iconNames?.length).toBeGreaterThan(100);
    expect(pack.map.Home).toBeDefined();
    expect(pack.iconNames).not.toContain('HomeBoldIcon');
  });

  it('resolves Lucide Home alias even when icons map only has House', async () => {
    const pack = await loadNavigationIconPack('lucide');
    expect(pack.map.House).toBeDefined();
    expect(pack.map.Home).toBeDefined();
  });
});
