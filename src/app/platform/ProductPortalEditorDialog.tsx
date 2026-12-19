import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import type { PlatformRouteBinding, PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import {
  COMPONENT_ALONE_PORTAL_SEGMENT,
  ROOT_PORTAL_SEGMENT,
  SITE_PORTAL_SEGMENT,
  STUDIO_PORTAL_SEGMENT,
} from '../../shared/api/contracts/platform/mountConstants';
import { useOptionalCulture } from '../../core/culture/CultureContext';
import { resolveNavLabel } from '../../core/culture/cultureShellKeys';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { CreateEditModalShell } from '../../shared/ui/CreateEditModalShell';
import { DynamicOutlet } from './DynamicOutlet';
import { resolveRouteBindingForPortalRemainder } from './platformConfigHelpers';

/** `{list}/edit/{id}` or `{list}/new` at the end of a portal path. */
const EDITOR_PATH_SUFFIX = /\/(?:edit\/[^/]+|new)\/?$/;

const NON_PRODUCT_PORTALS = new Set<string>([
  STUDIO_PORTAL_SEGMENT,
  ROOT_PORTAL_SEGMENT,
  SITE_PORTAL_SEGMENT,
  COMPONENT_ALONE_PORTAL_SEGMENT,
]);

/** Path of the list a product-portal editor belongs to, without the editor suffix. */
export function productPortalEditorListPath(pathname: string): string | null {
  const clean = pathname.split(/[?#]/)[0] ?? '';
  if (!EDITOR_PATH_SUFFIX.test(clean)) {
    return null;
  }
  const listPath = clean.replace(EDITOR_PATH_SUFFIX, '');
  return listPath && listPath !== clean ? listPath : null;
}

/**
 * In a product portal, an editor route is shown as a dialog over its list page
 * when the list path resolves to a different page binding. Studio keeps full-page editors.
 */
export function resolveProductPortalEditorParent(
  config: PlatformRuntimeConfig,
  mountId: string,
  pathname: string,
  portalSegment: string | null | undefined,
  binding: PlatformRouteBinding,
): { binding: PlatformRouteBinding; path: string } | null {
  const segment = portalSegment?.trim() ?? '';
  if (!segment || NON_PRODUCT_PORTALS.has(segment)) {
    return null;
  }
  const listPath = productPortalEditorListPath(pathname);
  if (!listPath) {
    return null;
  }
  const marker = `/${segment}/`;
  const markerIndex = listPath.indexOf(marker);
  if (markerIndex < 0) {
    return null;
  }
  const listRemainder = listPath.slice(markerIndex + marker.length);
  if (!listRemainder) {
    return null;
  }
  const listBinding = resolveRouteBindingForPortalRemainder(config, mountId, listRemainder, segment);
  if (!listBinding || listBinding.pageKey === binding.pageKey) {
    return null;
  }
  return { binding: listBinding, path: listPath };
}

/** Dialog chrome title: page nav label (create/edit), not a generic "Edit". */
export function resolveProductPortalEditorDialogTitle(input: {
  pageKey: string;
  pathname: string;
  t?: TranslationFn;
  fallbackTitle?: string | null;
}): string {
  const cleanPath = input.pathname.split(/[?#]/)[0] ?? '';
  const isCreate = /\/new\/?$/.test(cleanPath);
  const fallback = input.fallbackTitle?.trim() || (isCreate ? 'New' : 'Edit');
  return resolveNavLabel(input.t, input.pageKey, fallback);
}

export const ProductPortalEditorDialog: React.FC<{
  binding: PlatformRouteBinding;
  listPath: string;
}> = ({ binding, listPath }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const culture = useOptionalCulture();
  const title = resolveProductPortalEditorDialogTitle({
    pageKey: binding.pageKey,
    pathname,
    t: culture?.t,
    fallbackTitle: binding.nav?.label,
  });
  return (
    <CreateEditModalShell
      title={title}
      ariaLabel={title}
      size="maximized"
      onClose={() => navigate(listPath)}
      feedbackSurfacePageKey={binding.pageKey}
      bodyClassName="flex min-h-0 flex-1 flex-col p-0"
    >
      <DynamicOutlet binding={binding} />
    </CreateEditModalShell>
  );
};
