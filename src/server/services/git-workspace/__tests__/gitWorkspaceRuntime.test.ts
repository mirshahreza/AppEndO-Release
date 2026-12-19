import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyGitWorkspaceChromeToPageModules,
  filterGitWorkspaceHostRowsUnlessInstalled,
  filterGitWorkspaceNavigationUnlessInstalled,
  isGitWorkspaceRuntimeEnabled,
  requireGitWorkspacePackage,
} from '../gitWorkspaceRuntime';
import { isPluginRuntimeEnabled } from '../../../domain/package-domain/installStateRepository';

vi.mock('../../../domain/package-domain/installStateRepository', () => ({
  isPluginRuntimeEnabled: vi.fn(() => false),
}));

describe('gitWorkspaceRuntime', () => {
  beforeEach(() => {
    vi.mocked(isPluginRuntimeEnabled).mockReturnValue(false);
  });

  it('reports disabled when the package is not installed', () => {
    expect(isGitWorkspaceRuntimeEnabled()).toBe(false);
  });

  it('filters git page modules and bindings when the package is absent', () => {
    const rows = [
      { pageKey: 'dashboard' },
      { pageKey: 'git' },
      { pageKey: 'cache' },
    ];
    expect(filterGitWorkspaceHostRowsUnlessInstalled(rows).map((row) => row.pageKey)).toEqual([
      'dashboard',
      'cache',
    ]);
  });

  it('filters git from studio navigation when the package is absent', () => {
    const filtered = filterGitWorkspaceNavigationUnlessInstalled({
      groups: [{
        heading: 'Development',
        items: [
          { pageKey: 'idea-foundry' },
          { pageKey: 'git' },
        ],
      }],
    });
    expect(filtered.groups[0]?.items.map((item) => item.pageKey)).toEqual(['idea-foundry']);
  });

  it('rewrites git page modules to package loaders when installed', () => {
    vi.mocked(isPluginRuntimeEnabled).mockReturnValue(true);
    const [row] = applyGitWorkspaceChromeToPageModules([
      { pageKey: 'git', title: 'Legacy', loaderKind: 'core', loaderRef: 'core:Git', enabled: false },
    ]);
    expect(row?.loaderKind).toBe('package');
    expect(row?.loaderRef).toBe('git:git');
    expect(row?.ownerPackageId).toBe('git');
    expect(row?.enabled).toBe(true);
  });

  it('requireGitWorkspacePackage responds with 404 when disabled', () => {
    const json = vi.fn();
    const res = { status: vi.fn(() => ({ json })) };
    const next = vi.fn();
    requireGitWorkspacePackage({} as never, res as never, next);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });
});