import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';

const zipFiles = (zip: AdmZip) => ({
  list: () => zip.getEntries().filter((e) => !e.isDirectory).map((e) => e.entryName),
  readText: (name: string) => zip.getEntry(name)?.getData().toString('utf8') ?? null,
});
import {
  mergePackageCultureTranslations,
  readCultureEntries,
  type PackageCultureTranslations,
} from '../packageCultureTranslations.service';

describe('package culture translations (#111)', () => {
  it('reads culture/<bundleId>.json entries as string maps', () => {
    const zip = new AdmZip();
    zip.addFile('culture/us.json', Buffer.from(JSON.stringify({ 'pkg.title': 'Title', 'pkg.count': 3 })));
    zip.addFile('culture/iq.json', Buffer.from(JSON.stringify({ 'pkg.title': 'العنوان' })));
    zip.addFile('db/culture/us.json', Buffer.from('{}'));
    zip.addFile('culture/nested/us.json', Buffer.from('{}'));
    expect(readCultureEntries(zipFiles(zip), 'pkg')).toEqual({
      us: { 'pkg.title': 'Title' },
      iq: { 'pkg.title': 'العنوان' },
    });
  });

  it('refuses a culture file that is not a key map', () => {
    const zip = new AdmZip();
    zip.addFile('culture/us.json', Buffer.from('["a"]'));
    expect(() => readCultureEntries(zipFiles(zip), 'pkg')).toThrow(/culture\/us\.json in pkg/);
  });

  it('puts the bundle on top; the master bundle only fills missing keys elsewhere', () => {
    const translations: PackageCultureTranslations = {
      tag: 'abc',
      bundles: {
        us: { 'pkg.title': 'Title', 'pkg.only.us': 'English', 'nav.home': 'Package home' },
        iq: { 'pkg.title': 'العنوان' },
      },
    };
    expect(mergePackageCultureTranslations('us', { 'nav.home': 'Home' }, translations)).toEqual({
      'nav.home': 'Package home',
      'pkg.title': 'Title',
      'pkg.only.us': 'English',
    });
    expect(mergePackageCultureTranslations('iq', { 'nav.home': 'الرئيسية' }, translations)).toEqual({
      'nav.home': 'الرئيسية',
      'pkg.title': 'العنوان',
      'pkg.only.us': 'English',
    });
    expect(mergePackageCultureTranslations('ir', { a: 'b' }, { tag: '', bundles: {} })).toEqual({ a: 'b' });
  });
});
