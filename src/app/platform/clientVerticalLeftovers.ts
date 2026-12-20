/**
 * Client symbols a vertical package fills in (member-face classes, toolbar parts, shell header).
 * Every symbol forwards to the implementation an installed package registers with
 * `registerClientVerticalLeftovers` (from its client boot module) and falls back to the inert stub (#163).
 * Generated from platformClientVerticalStub.ts: regenerate it when the stub changes.
 */
import { createElement, type ComponentType } from 'react';
import * as stub from './platformClientVerticalStub';
export type { VerticalMembershipStatusIdMap, VerticalMemberFaceCaptionKind, VerticalLegacyFieldFilterToolbarChrome } from './platformClientVerticalStub';

/** The symbols a package may provide; each one replaces the stub of the same name. */
export type ClientVerticalLeftovers = { [K in keyof typeof stub]?: unknown };

const impls: ClientVerticalLeftovers = {};
const pick = <K extends keyof typeof stub>(name: K): (typeof stub)[K] => (impls[name] ?? stub[name]) as (typeof stub)[K];

export let VERTICAL_PRODUCT_PACKAGE_ID: (typeof stub)['VERTICAL_PRODUCT_PACKAGE_ID'] extends string ? string : (typeof stub)['VERTICAL_PRODUCT_PACKAGE_ID'] extends number ? number : (typeof stub)['VERTICAL_PRODUCT_PACKAGE_ID'] = stub.VERTICAL_PRODUCT_PACKAGE_ID;
export let VERTICAL_PRODUCT_PORTAL_SEGMENT: (typeof stub)['VERTICAL_PRODUCT_PORTAL_SEGMENT'] extends string ? string : (typeof stub)['VERTICAL_PRODUCT_PORTAL_SEGMENT'] extends number ? number : (typeof stub)['VERTICAL_PRODUCT_PORTAL_SEGMENT'] = stub.VERTICAL_PRODUCT_PORTAL_SEGMENT;
export let VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS: (typeof stub)['VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS'] extends string ? string : (typeof stub)['VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS'] extends number ? number : (typeof stub)['VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS'] = stub.VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS;
export let VERTICAL_CANDIDATE_PIPELINE_STAGES: (typeof stub)['VERTICAL_CANDIDATE_PIPELINE_STAGES'] extends string ? string : (typeof stub)['VERTICAL_CANDIDATE_PIPELINE_STAGES'] extends number ? number : (typeof stub)['VERTICAL_CANDIDATE_PIPELINE_STAGES'] = stub.VERTICAL_CANDIDATE_PIPELINE_STAGES;
export let VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS: (typeof stub)['VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS'] extends string ? string : (typeof stub)['VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS'] extends number ? number : (typeof stub)['VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS'] = stub.VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS;
export let VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS: (typeof stub)['VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS'] extends string ? string : (typeof stub)['VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS'] extends number ? number : (typeof stub)['VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS'] = stub.VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS;
export const isVerticalProductHostPageKey = ((...args: unknown[]) => (pick('isVerticalProductHostPageKey') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalProductHostPageKey;
export const isVerticalProductRoutePattern = ((...args: unknown[]) => (pick('isVerticalProductRoutePattern') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalProductRoutePattern;
export const verticalMemberFaceCaptionTextClass = ((...args: unknown[]) => (pick('verticalMemberFaceCaptionTextClass') as (...a: unknown[]) => unknown)(...args)) as typeof stub.verticalMemberFaceCaptionTextClass;
export const resolveVerticalAllocatedMembershipUsername = ((...args: unknown[]) => (pick('resolveVerticalAllocatedMembershipUsername') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalAllocatedMembershipUsername;
export const resolveVerticalLegacyFieldFilterToolbarChrome = ((...args: unknown[]) => (pick('resolveVerticalLegacyFieldFilterToolbarChrome') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalLegacyFieldFilterToolbarChrome;
export const VerticalLegacyFieldFilterBarToggle = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalLegacyFieldFilterBarToggle as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalLegacyFieldFilterBarToggle;
export const VerticalMemberDirectoryLegacyFilterBarPanel = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberDirectoryLegacyFilterBarPanel as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberDirectoryLegacyFilterBarPanel;
export const VerticalMemberListToolbarActionsEnd = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberListToolbarActionsEnd as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberListToolbarActionsEnd;
export const VerticalMemberListToolbarRefreshControl = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberListToolbarRefreshControl as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberListToolbarRefreshControl;
export const useVerticalLegacyFieldFilterBarMode = ((...args: unknown[]) => (pick('useVerticalLegacyFieldFilterBarMode') as (...a: unknown[]) => unknown)(...args)) as typeof stub.useVerticalLegacyFieldFilterBarMode;
export const useVerticalNavPageShellHeader = ((...args: unknown[]) => (pick('useVerticalNavPageShellHeader') as (...a: unknown[]) => unknown)(...args)) as typeof stub.useVerticalNavPageShellHeader;

/** Called by a package's client boot module before the app renders. Later calls add to earlier ones. */
export function registerClientVerticalLeftovers(next: ClientVerticalLeftovers): void {
  for (const [name, value] of Object.entries(next)) {
    if (value === undefined || !(name in stub)) continue;
    (impls as Record<string, unknown>)[name] = value;
  }
  if (next.VERTICAL_PRODUCT_PACKAGE_ID !== undefined) VERTICAL_PRODUCT_PACKAGE_ID = next.VERTICAL_PRODUCT_PACKAGE_ID as typeof VERTICAL_PRODUCT_PACKAGE_ID;
  if (next.VERTICAL_PRODUCT_PORTAL_SEGMENT !== undefined) VERTICAL_PRODUCT_PORTAL_SEGMENT = next.VERTICAL_PRODUCT_PORTAL_SEGMENT as typeof VERTICAL_PRODUCT_PORTAL_SEGMENT;
  if (next.VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS !== undefined) VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS = next.VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS as typeof VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS;
  if (next.VERTICAL_CANDIDATE_PIPELINE_STAGES !== undefined) VERTICAL_CANDIDATE_PIPELINE_STAGES = next.VERTICAL_CANDIDATE_PIPELINE_STAGES as typeof VERTICAL_CANDIDATE_PIPELINE_STAGES;
  if (next.VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS !== undefined) VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS = next.VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS as typeof VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS;
  if (next.VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS !== undefined) VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS = next.VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS as typeof VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS;
}
