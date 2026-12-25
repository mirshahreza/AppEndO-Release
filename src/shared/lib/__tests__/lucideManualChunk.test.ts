import { describe, expect, it } from 'vitest';

import { lucideIconFileByExport, namedLucideImports } from '../../../../scripts/vite/appLucideIcons';
import { lucideIconManualChunk } from '../../../../scripts/vite/lucideManualChunk';

const icon = (name: string) => `/app/node_modules/lucide-react/dist/esm/icons/${name}.js`;

describe('lucideIconManualChunk', () => {
  it('leaves imported icons with their callers and buckets only the dynamic catalog', () => {
    expect(lucideIconManualChunk(
      icon('chevron-down'),
      ['/app/src/layouts/adminShell/AdminShellHeader.tsx'],
    )).toBeUndefined();

    expect(lucideIconManualChunk(
      icon('circle'),
      ['/app/node_modules/lucide-react/dist/esm/lucide-react.js'],
    )).toBeUndefined();

    expect(lucideIconManualChunk(
      icon('a-arrow-down'),
      [],
      ['/app/node_modules/lucide-react/dynamic.mjs'],
    )).toBe('lucide-lazy-a-');
  });

  it('does not assign a chunk when the module graph has no importers yet', () => {
    expect(lucideIconManualChunk(icon('menu'), [])).toBeUndefined();
    expect(lucideIconManualChunk('/app/src/App.tsx', ['/app/src/main.tsx'])).toBeUndefined();
  });

  it('puts icons named in code into one shared chunk', () => {
    const mjs = '/app/node_modules/lucide-react/dist/esm/icons/house.mjs';
    expect(lucideIconManualChunk(mjs, ['/app/src/a.tsx'], [], new Set(['house']))).toBe('app-icons');
    expect(namedLucideImports("import { Home, type LucideIcon,\n X as Close } from 'lucide-react';")).toEqual(['Home', 'X']);
    expect(lucideIconFileByExport("export { default as Home, default as House } from './icons/house.mjs';").get('Home'))
      .toBe('house');
  });
});
