/** Platform repo: private vertical client symbols (inert stubs). */
import type { ReactNode } from 'react';

export const VERTICAL_PRODUCT_PACKAGE_ID = 'private-vertical';
export const VERTICAL_PRODUCT_PORTAL_SEGMENT = 'private-vertical';
export const VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS: readonly string[] = [];
export const VERTICAL_CANDIDATE_PIPELINE_STAGES: readonly never[] = [];
export const VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS = '';
export const VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS = '';
export type VerticalMembershipStatusIdMap = Record<string, string>;
export type VerticalMemberFaceCaptionKind = 'default';

export function isVerticalProductHostPageKey(_pageKey: string): boolean { return false; }
export function isVerticalProductRoutePattern(_route: string): boolean { return false; }
export function verticalMemberFaceCaptionTextClass(..._args: unknown[]): string { return ''; }
export function resolveVerticalAllocatedMembershipUsername(username: string, id?: number): string {
  const trimmed = username.trim();
  if (trimmed) return trimmed;
  return id != null ? String(id) : '';
}
export type VerticalLegacyFieldFilterToolbarChrome = {
  quickSearchVisible: boolean;
  refreshInFiltersCluster: boolean;
};

export function resolveVerticalLegacyFieldFilterToolbarChrome(input?: {
  hasLegacyFilterModeSwitch?: boolean;
  legacyFieldFilterModeActive?: boolean;
  refreshEnabled?: boolean;
}): VerticalLegacyFieldFilterToolbarChrome {
  const legacyActive = input?.legacyFieldFilterModeActive === true;
  return {
    quickSearchVisible: !legacyActive,
    refreshInFiltersCluster: legacyActive && input?.refreshEnabled === true,
  };
}
export function VerticalLegacyFieldFilterBarToggle(_props: Record<string, unknown>): null { return null; }
export function VerticalMemberDirectoryLegacyFilterBarPanel(_props: Record<string, unknown>): null { return null; }
export function VerticalMemberListToolbarActionsEnd(_props: Record<string, unknown>): null { return null; }
export function VerticalMemberListToolbarRefreshControl(_props: Record<string, unknown>): null { return null; }
export function useVerticalLegacyFieldFilterBarMode(): Record<string, never> { return {}; }
export function useVerticalNavPageShellHeader(): Record<string, never> { return {}; }
