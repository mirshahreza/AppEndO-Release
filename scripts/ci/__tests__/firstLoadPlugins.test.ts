import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { entrySizeProblem, type BuiltChunk } from '../../vite/entrySizeBudgetPlugin';
import { tablerIconBuckets, tablerIconChunk } from '../../vite/tablerIconBucketsPlugin';
import { prodIndexHtmlPlugin } from '../../vite/prodIndexHtmlPlugin';
import { isSharedUiBarrel } from '../../vite/sharedUiBarrelPlugin';

const chunk = (over: Partial<BuiltChunk>): BuiltChunk => ({
  fileName: 'assets/index.js', isEntry: true, bytes: 100, modules: [], ...over,
});

describe('first-load build plugins', () => {
  it('stops a build whose entry is too large and names what is in it', () => {
    const problem = entrySizeProblem([
      chunk({ bytes: 5_300_000, modules: [{ id: 'C:\\app\\src\\small.ts', bytes: 10 }, { id: 'C:\\app\\src\\editor.ts', bytes: 900_000 }] }),
    ]);
    expect(problem).toContain('5.30 MB');
    expect(problem!.indexOf('src/editor.ts')).toBeLessThan(problem!.indexOf('src/small.ts'));
  });

  it('accepts a small entry and ignores the size of lazy chunks', () => {
    expect(entrySizeProblem([chunk({}), chunk({ isEntry: false, bytes: 9_000_000 })])).toBeNull();
  });

  it('treats only the shared UI index as free of side effects', () => {
    expect(isSharedUiBarrel('C:\\app\\src\\shared\\ui\\index.ts')).toBe(true);
    expect(isSharedUiBarrel('/app/src/shared/ui/dialog/index.ts')).toBe(false);
  });

  it('groups icons into small files, each icon in exactly one, found by its longest prefix', () => {
    const names = ['IconA', 'IconAb', 'IconAbc', 'IconAbd', 'IconB', 'Icon123', 'IconAB2'];
    const buckets = tablerIconBuckets(names, 2);
    expect([...buckets.values()].flat().sort()).toEqual([...names].sort());
    for (const [key, icons] of buckets) {
      for (const icon of icons) {
        const stem = icon.replace(/^Icon/, '').toLowerCase();
        const found = [...buckets.keys()].filter((other) => stem.startsWith(other)).sort((left, right) => right.length - left.length)[0];
        expect(found, icon).toBe(key);
      }
    }
  });

  it('starts the first API requests in the head of the built page only', () => {
    const plugin = prodIndexHtmlPlugin();
    expect(plugin.apply).toBe('build');
    const { handler } = plugin.transformIndexHtml as { handler: (html: string) => string };
    const html = handler(fs.readFileSync('index.html', 'utf8'));
    expect(html.indexOf('__appendoFirstRequests')).toBeGreaterThan(0);
    expect(html.indexOf('__appendoFirstRequests')).toBeLessThan(html.indexOf('<title>'));
    // A synchronous request in the page stops the browser from reading the rest of it.
    expect(html).not.toContain("'/api/boot', false");
    expect(html).toContain('src="/src/main.tsx"');
  });

  it('names the icon chunks: menu icons and the shared factory apart from the groups', () => {
    const icon = (name: string) => `C:\\app\\node_modules\\@tabler\\icons-react\\dist\\esm\\icons\\${name}.mjs`;
    const bucket = '\0virtual:tabler-icon-bucket/ma';
    expect(tablerIconChunk(icon('IconMap'), [bucket, '/src/packs/tablerMenuIcons.js'])).toBe('menu-icons');
    expect(tablerIconChunk('/app/node_modules/@tabler/icons-react/dist/esm/createReactComponent.mjs', [])).toBe('menu-icons');
    expect(tablerIconChunk(icon('IconMail'), [bucket])).toBe('tabler-icons-ma');
    expect(tablerIconChunk(bucket, [])).toBe('tabler-icons-ma');
    expect(tablerIconChunk('/app/src/main.tsx', [])).toBeUndefined();
  });
});
