import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findBoundaryViolations, globToRegExp, listSourceFiles } from '../src/boundaries';
import { formatTraceHits, scanForTraces } from '../src/guards';
import { composeTranslations } from '../src/i18n';
import { forbiddenTermsFor, loadCatalog, releaseGroup, requireProduct, validateCatalog, validateProduct } from '../src/products';
import { minimumChanges, missingMinimums, readSteps, validateSteps } from '../src/schemaSteps';
import { newProductFiles } from '../src/commands/products';
import { composeByPackages } from '../../../src/server/verticals/productComposition';

const repo = path.resolve(__dirname, '../../..');
const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-prod-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
const write = (root: string, rel: string, body: unknown) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), typeof body === 'string' ? body : JSON.stringify(body));
};
const pkg = (id: string, extra: Record<string, unknown> = {}) => ({ id, version: '1.0.0', platform: '>=0', engine: 'sqlserver', ...extra });

describe('repository product files (guard: every product is valid)', () => {
  const catalog = loadCatalog(repo);
  it('has only appendo-public (other products live outside the platform repo), and it is valid', () => {
    expect([...catalog.products.keys()]).toEqual(['appendo-public']);
    expect(validateCatalog(catalog)).toEqual([]);
  });
  it('ships no packages in appendo-public', () => {
    expect(requireProduct(catalog, 'appendo-public').packages).toEqual([]);
  });
  it('releases appendo-public together with the platform', () => {
    expect(releaseGroup(catalog, 'platform')).toEqual(['platform', 'appendo-public']);
  });
  it('package imports stay inside platform + dependsOn (known older ones are in the baseline)', () => {
    const baseline = new Set(fs.readFileSync(path.join(repo, 'tools/appendo-cli/boundary-baseline.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')));
    const fresh = findBoundaryViolations(catalog, listSourceFiles(repo, ['src', 'scripts']))
      .map((v) => `${v.file} -> ${v.imports}`).filter((l) => !baseline.has(l));
    expect(fresh).toEqual([]);
  }, 120_000);
});

describe('product rules', () => {
  const setup = () => {
    const root = tmp();
    write(root, 'packages/base/package.appendo.json', pkg('base', { public: true }));
    write(root, 'packages/shop/package.appendo.json', pkg('shop', { dependsOn: { base: '>=1' }, forbiddenTerms: ['shopx'] }));
    write(root, 'packages/other/package.appendo.json', pkg('other', { forbiddenTerms: ['otherpkg'] }));
    return root;
  };
  const product = (extra: Record<string, unknown>) => ({
    id: 'p', version: '1.0.0', packages: ['shop', 'base'], forbid: ['other'],
    target: { type: 'git-push', repo: 'o/AppEndO-P-Built', secretPrefix: 'P_DEPLOY' },
    server: { deployRoot: '/opt/p', appUser: 'p', slotPorts: { a: 3000, b: 3001 }, nginxSiteName: 'p' },
    ...extra,
  });
  it('accepts a complete product', () => {
    const root = setup();
    write(root, 'products/p.product.json', product({}));
    const c = loadCatalog(root);
    expect(validateCatalog(c)).toEqual([]);
    expect(forbiddenTermsFor(c, requireProduct(c, 'p'))).toEqual([{ packageId: 'other', term: 'otherpkg' }]);
  });
  it('refuses a missing dependency, a listed+forbidden package and a bad Built repo name', () => {
    const root = setup();
    write(root, 'products/p.product.json', product({ packages: ['shop'] }));
    expect(validateCatalog(loadCatalog(root)).join('\n')).toMatch(/needed by another listed package/);
    write(root, 'products/p.product.json', product({ forbid: ['shop'] }));
    expect(validateCatalog(loadCatalog(root)).join('\n')).toMatch(/both listed and forbidden/);
    write(root, 'products/p.product.json', product({ target: { type: 'git-push', repo: 'o/Whatever', secretPrefix: 'P' } }));
    expect(() => loadCatalog(root)).toThrow(/AppEndO-<Product>-Built/);
  });
  it('a source-export product lists only public packages, forbids every private one and has no secrets', () => {
    const root = setup();
    write(root, 'products/pub.product.json', { id: 'pub', version: '1.0.0', packages: ['base', 'shop'], secrets: ['licence-key'], target: { type: 'source-export', repo: 'o/R' } });
    const problems = validateProduct(loadCatalog(root), loadCatalog(root).products.get('pub')!).join('\n');
    expect(problems).toMatch(/"shop" is private/);
    expect(problems).toMatch(/no secrets/);
    expect(problems).toMatch(/must forbid every private package/);
  });
  it('appendo new product writes a valid product with its own Built repo', () => {
    const root = setup();
    for (const [rel, body] of Object.entries(newProductFiles('museum-shop', 'o'))) write(root, rel, body);
    const c = loadCatalog(root);
    expect(validateCatalog(c)).toEqual([]);
    expect((c.products.get('museum-shop')!.target as { repo: string }).repo).toBe('o/AppEndO-MuseumShop-Built');
  });
});

describe('composition and guards', () => {
  it('keeps only the modules of listed packages', () => {
    const mods = [{ id: 'private-vertical' }, { id: 'optional-product' }];
    expect(composeByPackages(mods, ['private-vertical', 'base']).map((m) => m.id)).toEqual(['private-vertical']);
    expect(composeByPackages(mods, null)).toHaveLength(2);
  });
  it('finds forbidden package words in file names and contents (hard stop)', () => {
    const root = tmp();
    // A whole word or a prefix ending in "-" is a hit; a longer word that only starts with the term is not.
    write(root, 'dist/assets/shx-objects.js', 'x');
    write(root, 'dist/server.cjs', 'require("./a"); // shopx module');
    write(root, 'dist/ok.js', 'shopxable is a wizard');
    write(root, 'node_modules/x/shopx.js', 'shopx');
    const hits = scanForTraces(root, [{ term: 'shopx', packageId: 'shop' }, { term: 'shx-', packageId: 'shop' }]);
    expect(hits.map((h) => h.file).sort()).toEqual(['dist/assets/shx-objects.js', 'dist/server.cjs']);
    expect(formatTraceHits(hits)).toMatch(/package shop/);
  });
  it('glob matching', () => {
    expect(globToRegExp('src/features/optional-product-*/**').test('src/features/optional-product-x/a/b.ts')).toBe(true);
    expect(globToRegExp('src/features/optional-product-*/**').test('src/features/vertical/a.ts')).toBe(false);
  });
});

describe('translations', () => {
  it('layers platform, packages in order, then product; stops on a duplicate key with different text', () => {
    const out = composeTranslations({
      platform: [{ name: 'platform', locale: 'fa', entries: { save: 'ذخیره', title: 'A' } }],
      packages: [
        { name: 'base', locale: 'fa', entries: { title: 'B', page: 'صفحه' } },
        { name: 'shop', locale: 'fa', entries: { page: 'برگه', same: 'x' } },
        { name: 'other', locale: 'fa', entries: { same: 'x' } },
      ],
      product: [{ name: 'product', locale: 'fa', entries: { save: 'ثبت' } }],
    });
    expect(out.byLocale.fa).toMatchObject({ save: 'ثبت', title: 'B', page: 'برگه' });
    expect(out.conflicts).toEqual([{ locale: 'fa', key: 'page', first: 'base', second: 'shop' }]);
  });
});

describe('schema steps', () => {
  it('reads contract and package headers, numbered seeds, and the per-package minimum', () => {
    const root = tmp();
    write(root, 'changes/0001_a.sql', '-- 0001\nSELECT 1');
    write(root, 'changes/0002_b.sql', '-- package: shop\nSELECT 2');
    write(root, 'changes/0003_drop.sql', '-- contract\n-- package: shop\nDROP TABLE x');
    write(root, 'changes/0004_c.sql', '-- package: absent\nSELECT 4');
    write(root, 'seeds/0001_s.sql', 'INSERT 1');
    const steps = [...readSteps(path.join(root, 'changes'), 'change'), ...readSteps(path.join(root, 'seeds'), 'seed')];
    expect(steps.find((s) => s.id === '0003')).toMatchObject({ contract: true, packageId: 'shop' });
    expect(validateSteps(steps)).toEqual([]);
    const min = minimumChanges(steps, ['shop']);
    expect(min).toEqual({ platform: '0001', shop: '0002' });
    expect(missingMinimums(min, ['0001'])).toEqual(['shop needs change 0002']);
    expect(missingMinimums(min, ['0001', '0002'])).toEqual([]);
  });
  it('the repo changes/ folder is valid', () => {
    expect(validateSteps(readSteps(path.join(repo, 'changes'), 'change'))).toEqual([]);
  });
});
