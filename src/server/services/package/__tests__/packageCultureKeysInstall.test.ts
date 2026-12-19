import { describe, expect, it } from 'vitest';
import { mergeCultureTranslationBundles } from '../../platform/platformCultureTranslationsSeed';
import { overlayPackageCultureKeysOnBundles } from '../packageCultureKeysSidecar';

describe('overlayPackageCultureKeysOnBundles', () => {
  it('overwrites stale hub labels in the English master bundle only', () => {
    const next = overlayPackageCultureKeysOnBundles(
      {
        us: { 'nav.files-tool': 'Files Tool', 'nav.users': 'Users' },
        ir: { 'nav.files-tool': 'Files Tool', 'nav.users': 'Users' },
      },
      { 'nav.files-tool': 'Sftp', 'nav.shell-tool': 'SSH' },
    );
    expect(next.us).toEqual({
      'nav.files-tool': 'Sftp',
      'nav.users': 'Users',
      'nav.shell-tool': 'SSH',
    });
    expect(next.ir?.['nav.files-tool']).toBe('Files Tool');
    expect(next.ir?.['nav.shell-tool']).toBeUndefined();
  });

  it('overlays keys on the bundle a culture_keys entry names', () => {
    const next = overlayPackageCultureKeysOnBundles(
      { us: { 'pkg.title': 'Title' }, ir: { 'nav.users': 'Users' } },
      { 'pkg.title': 'عنوان' },
      'ir',
    );
    expect(next.ir).toEqual({ 'nav.users': 'Users', 'pkg.title': 'عنوان' });
    expect(next.us).toEqual({ 'pkg.title': 'Title' });
  });

  it('refreshes shipped locale packs from seed over stored bundles', () => {
    const merged = mergeCultureTranslationBundles(
      { us: { 'nav.files-tool': 'Files Tool' } },
      { us: { 'nav.files-tool': 'Sftp' } },
    );
    expect(merged.us?.['nav.files-tool']).toBe('Sftp');
    const next = overlayPackageCultureKeysOnBundles(merged, { 'nav.files-tool': 'Sftp' });
    expect(next.us?.['nav.files-tool']).toBe('Sftp');
  });

  it('refreshes logs and retention copy from seed over stored bundles', () => {
    const merged = mergeCultureTranslationBundles(
      {
        us: {
          'operations.retention.dryRun': 'Discard',
          'nav.users': 'People',
        },
      },
      {
        us: {
          'operations.retention.dryRun': 'Dry-run',
          'nav.users': 'Users',
        },
      },
    );
    expect(merged.us?.['operations.retention.dryRun']).toBe('Dry-run');
    expect(merged.us?.['nav.users']).toBe('Users');
  });
});
