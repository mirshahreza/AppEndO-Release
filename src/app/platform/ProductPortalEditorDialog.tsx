import React from 'react';
import { LogOut, SquarePen } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';

import type { PlatformRouteBinding, PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import {
  COMPONENT_ALONE_PORTAL_SEGMENT,
  ROOT_PORTAL_SEGMENT,
  SITE_PORTAL_SEGMENT,
  STUDIO_PORTAL_SEGMENT,
} from '../../shared/api/contracts/platform/mountConstants';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { lookupEmbeddedEnglish } from '../../core/culture/embeddedTranslationBundles';
import { resolveNavLabel } from '../../core/culture/cultureShellKeys';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { NavigationIcon } from '../../shared/lib/navigationIcons/NavigationIcon';
import { EditorCloseGuardProvider, useEditorCloseGuard } from '../../shared/context/EditorCloseGuardContext';
import { ConfirmDialogShell } from '../../shared/ui/ConfirmDialogShell';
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
  const translate = input.t ?? lookupEmbeddedEnglish;
  const fallback = input.fallbackTitle?.trim() || translate(isCreate ? 'actions.new' : 'actions.edit');
  return resolveNavLabel(input.t, input.pageKey, fallback);
}

export const ProductPortalEditorDialog: React.FC<{
  binding: PlatformRouteBinding;
  listPath: string;
}> = ({ binding, listPath }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const t = useOptionalCultureT();
  const { setUnsaved, hasUnsavedChanges } = useEditorCloseGuard();
  const [confirmingClose, setConfirmingClose] = React.useState(false);
  const title = resolveProductPortalEditorDialogTitle({
    pageKey: binding.pageKey,
    pathname,
    t,
    fallbackTitle: binding.nav?.label,
  });
  return (
    <CreateEditModalShell
      title={(
        <span className="inline-flex min-w-0 items-center gap-2">
          <NavigationIcon iconRef={binding.nav?.icon} className="h-4 w-4 shrink-0" fallback={SquarePen} />
          <span className="truncate">{title}</span>
        </span>
      )}
      ariaLabel={title}
      size="maximized"
      onClose={() => (hasUnsavedChanges() ? setConfirmingClose(true) : navigate(listPath))}
      feedbackSurfacePageKey={binding.pageKey}
      bodyClassName="flex min-h-0 flex-1 flex-col p-0"
    >
      <EditorCloseGuardProvider value={setUnsaved}>
        <DynamicOutlet binding={binding} />
      </EditorCloseGuardProvider>
      <ConfirmDialogShell
        open={confirmingClose}
        title={t('sharedUi.unsavedClose.title')}
        confirmLabel={t('sharedUi.unsavedClose.confirm')}
        confirmIcon={<LogOut className="h-3.5 w-3.5 rtl:-scale-x-100" />}
        cancelLabel={t('sharedUi.unsavedClose.cancel')}
        onClose={() => setConfirmingClose(false)}
        onConfirm={() => navigate(listPath)}
      >
        {t('sharedUi.unsavedClose.message')}
      </ConfirmDialogShell>
    </CreateEditModalShell>
  );
};
