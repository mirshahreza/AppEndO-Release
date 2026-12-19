import { describe, expect, it } from 'vitest';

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
});
