import { describe, expect, it, vi } from 'vitest';

const listPageModuleFiles = vi.fn();
vi.mock('../../../../core/platform-registry/PlatformRegistryFileStore', () => ({
  listPageModuleFiles: () => listPageModuleFiles(),
}));

import { resolveAccessAssistantEligibility } from '../accessAssistant.service';

describe('resolveAccessAssistantEligibility — edit component', () => {
  it('enables edit for designer pages with a pinned component path', () => {
    listPageModuleFiles.mockReturnValue([
      {
        pageKey: 'vertical-members-all',
        loaderKind: 'designer',
        loaderRef: 'general/vertical-members-all@v39',
      },
    ]);

    const result = resolveAccessAssistantEligibility('vertical-members-all');
    expect(result.editComponent).toEqual({
      enabled: true,
      componentSlug: 'vertical-members-all',
    });
  });

  // appendo-package:private-vertical:start
  it('enables edit for dossier designer pages using the member-dossier slug', () => {
    listPageModuleFiles.mockReturnValue([
      {
        pageKey: 'vertical-member-dossier-view',
        loaderKind: 'designer',
        loaderRef: 'general/member-dossier@v1',
      },
    ]);

    const result = resolveAccessAssistantEligibility('vertical-member-dossier-view');
    expect(result.editComponent).toEqual({
      enabled: true,
      componentSlug: 'member-dossier',
    });
  });
  // appendo-package:private-vertical:end

  it('disables edit for core modules', () => {
    listPageModuleFiles.mockReturnValue([
      {
        pageKey: 'users',
        loaderKind: 'core',
        loaderRef: 'users',
      },
    ]);

    const result = resolveAccessAssistantEligibility('users');
    expect(result.editComponent).toEqual({
      enabled: false,
      reason: 'Core module — edit in codebase.',
    });
  });
});
