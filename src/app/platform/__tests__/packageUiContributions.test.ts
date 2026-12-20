import { describe, expect, it } from 'vitest';
import {
  registerPackageUiContributions,
  resetPackageUiContributionsForTests,
  resolveAvatarCaption,
  resolveListToolbarChrome,
} from '../packageUiContributions';

describe('package UI contributions', () => {
  it('uses a plain username caption when no package is registered', () => {
    resetPackageUiContributionsForTests();
    expect(resolveAvatarCaption({ id: 4, username: 'ada' })).toEqual({
      text: 'ada',
      className: 'text-slate-600',
    });
    expect(resolveListToolbarChrome('my-inbox', {
      hasFilterModeSwitch: false,
      filterModeActive: false,
      refreshEnabled: true,
    })).toEqual({
      quickSearchVisible: true,
      refreshInFiltersCluster: true,
    });
  });

  it('uses a registered caption when a package contributes one', () => {
    registerPackageUiContributions({
      avatarCaption: {
        resolve: () => ({ text: '871261', className: 'text-sky-700' }),
      },
    });
    expect(resolveAvatarCaption({ id: 4, username: 'ada' }).text).toBe('871261');
    resetPackageUiContributionsForTests();
  });
});
