import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const routesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const verticalRouteFiles = ['vertical.routes.ts', 'optional-product.routes.ts'].filter((file) =>
  fs.existsSync(path.join(routesDir, file)),
);

/**
 * The server is bundled into one file, which only includes modules reached by a literal
 * import('...') path. A variable path (import(slice.modulePath)) builds fine but the built
 * server fails at boot with ERR_MODULE_NOT_FOUND (#723 / #728 / #735).
 */
(verticalRouteFiles.length ? describe.each(verticalRouteFiles) : describe.skip.each([]))(
  '%s lazy route slices',
  (file) => {
    const source = fs.readFileSync(path.join(routesDir, file), 'utf8');

    it('uses only literal-path dynamic imports', () => {
      const nonLiteral = [...source.matchAll(/\bimport\(\s*([^'"\s)][^)]*)\)/g)].map((m) => m[0]);
      expect(nonLiteral).toEqual([]);
    });

    it('loads each slice from the same path as its modulePath', () => {
      const slices = [...source.matchAll(/modulePath:\s*'([^']+)'[^\n]*?load:\s*\(\)\s*=>\s*import\('([^']+)'\)/g)];
      const declared = [...source.matchAll(/modulePath:\s*'/g)].length;
      expect(slices.length).toBe(declared);
      expect(declared).toBeGreaterThan(0);
      for (const [, modulePath, loadPath] of slices) expect(loadPath).toBe(modulePath);
    });
  },
);

describe('platform route slices', () => {
  it('does not ship private-vertical/optional-product route entry files in this repository', () => {
    expect(verticalRouteFiles).toEqual([]);
  });
});