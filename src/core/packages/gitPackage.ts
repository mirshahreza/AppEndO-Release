export const GIT_PACKAGE_ID = 'git';
export const GIT_PACKAGE_NAME = 'Git workspace';
export const GIT_PACKAGE_VERSION = '1.0.0';
export const GIT_PAGE_KEY = 'git';

export function isGitWorkspacePageKey(pageKey: string): pageKey is typeof GIT_PAGE_KEY {
  return pageKey === GIT_PAGE_KEY;
}