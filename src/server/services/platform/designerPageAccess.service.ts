import { parseComponentAloneRoutePattern } from '../../../app/platform/platformConfigHelpers';
import { stripPinnedDesignerLoaderRef } from '../../../domain/component-designer/publishLoaderRef';
import type { PlatformRuntimeConfig } from '../../../shared/api/contracts/platform/types';
import { canonicalizeDesignerItemSlug } from '../../../shared/lib/designerComponentPath';
import { rolesHaveFunctionAccessBypass } from '../../../shared/lib/server-functions/functionAccessBypass';
import { readDesignerPublishIndex } from '../../domain/component-designer/publishIo';
import type { AuthRequestContext } from '../../middleware/auth.middleware';
import { canAuthOpenPage } from '../feedback/feedbackPageAccess';
import { getPlatformRuntimeConfig } from './platformRuntimeConfig.service';

/**
 * #327 A6, Q5 — who may read a Designer page: whoever may open a route that shows it. The rule is the
 * one of the route guard (`canAuthOpenPage`). A page that no enabled route shows is for ADMIN and
 * DEVELOPER only.
 */

/** Same lookup as `getDesignerPublishEntry`, over one read of the index. */
const createDraftIdResolver = (): ((loaderRef: string) => string) => {
  const { components } = readDesignerPublishIndex();
  const bySlug = new Map<string, string>();
  for (const entry of Object.values(components)) {
    const slug = canonicalizeDesignerItemSlug(entry.componentPath);
    if (slug && !bySlug.has(slug)) bySlug.set(slug, entry.draftId);
  }
  return (loaderRef) => {
    const path = stripPinnedDesignerLoaderRef(loaderRef);
    return components[path]?.draftId ?? bySlug.get(canonicalizeDesignerItemSlug(path)) ?? path;
  };
};

export const canOpenDesignerPage = (
  config: Pick<PlatformRuntimeConfig, 'bindings' | 'pageModules' | 'shells'>,
  draftId: string,
  auth: AuthRequestContext,
): boolean => {
  if (rolesHaveFunctionAccessBypass([...(auth.roles ?? []), auth.role ?? ''])) return true;
  const draftIdOf = createDraftIdResolver();
  const byRoute = config.bindings.some((binding) => {
    if (!binding.enabled) return false;
    const pageModule = config.pageModules.find((page) => page.pageKey === binding.pageKey) ?? null;
    const loaderRef = parseComponentAloneRoutePattern(binding.routePattern)
      ?? (pageModule?.loaderKind === 'designer' ? pageModule.loaderRef : null);
    return Boolean(loaderRef)
      && draftIdOf(loaderRef!) === draftId
      && canAuthOpenPage({ pageKey: binding.pageKey, auth, bindings: [binding], pageModule });
  });
  if (byRoute) return true;
  // The "not found" page of a portal is shown to everyone who is signed in.
  return Boolean(auth.userId) && (config.shells ?? []).some((shell) => (
    shell.enabled && Boolean(shell.notFoundPageRef?.trim()) && draftIdOf(shell.notFoundPageRef!) === draftId
  ));
};

export const userCanOpenDesignerPage = async (draftId: string, auth: AuthRequestContext): Promise<boolean> => (
  canOpenDesignerPage(await getPlatformRuntimeConfig(), draftId, auth)
);
