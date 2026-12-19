import { describe, expect, it } from 'vitest';
import {
  isClientComponentEditSlug,
  resolvePackagePageKeyToEditSlug,
} from '../clientComponentEditSlug';

describe('clientComponentEditSlug', () => {
  it('rejects package loader ref shapes', () => {
    expect(isClientComponentEditSlug('pkg:vertical-member-dossier-view')).toBe(false);
  });

  it('maps dossier view/edit routes to one layout slug', () => {
    expect(resolvePackagePageKeyToEditSlug('vertical-member-dossier-view')).toBe('member-dossier');
    expect(resolvePackagePageKeyToEditSlug('vertical-member-dossier-edit')).toBe('member-dossier');
    expect(resolvePackagePageKeyToEditSlug('vertical-targhin-requests')).toBe('targhin-requests');
  });
});
