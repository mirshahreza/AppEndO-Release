import React, { Suspense } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { createDefaultBindingDefinitions } from '../../domain/component-designer/bindingRegistry';
import { parsePinnedDesignerLoaderRef } from '../../domain/component-designer/publishLoaderRef';
import {
  loadPublishedDesignerPageDraft,
  componentDesignerQueryKeys,
  designerPublishedPageQueryRetry,
  designerPublishedPageQueryRetryDelay,
} from '../../shared/api/queries/component-designer';
import { formatQueryError, isAbortError } from '../../shared/api/client';
import { AppRouteLoading } from '../../components/AppRouteLoading';
import { useAuth } from '../../contexts/AuthContext';
import { useDesignerPublishedShellHeader } from './useDesignerPublishedShellHeader';
import { useComponentUsageHitOnce } from '../../shared/lib/useComponentUsageHitOnce';
import { useOptionalActiveStudioPageKey } from '../../shared/context/ActiveStudioPageKeyContext';
import { ENDO_FORM_QUERY_PARAM, takeEndoFormHandoff, type EndoFormHandoff } from '../../shared/lib/endo/endoFormHandoff';
import { EndoFormHandoffProvider } from '../../shared/lib/endo/EndoFormHandoffContext';
import {
  MEMBER_DOSSIER_DESIGNER_COMPONENT_PATH,
  MemberDossierDesignerPublishedShell,
} from './memberDossierDesignerPublishedShell';

type DesignerPublishedPageProps = {
  slug: string;
};

const DesignerDocumentPreview = React.lazy(() =>
  import('../../domain/component-designer/designerRuntimePreview').then((module) => ({
    default: module.DesignerDocumentPreview,
  })),
);

const EMPTY_BINDING_DEFINITIONS = createDefaultBindingDefinitions();

export const shouldShowDesignerPublishedDraftLoading = (input: {
  authLoading: boolean;
  hasDraftData: boolean;
  isPending: boolean;
  isFetching: boolean;
}): boolean => {
  if (input.hasDraftData) {
    return false;
  }
  return input.authLoading || input.isPending || input.isFetching;
};

export const buildRouteParamsFromRouter = (
  params: Record<string, string | undefined>,
  searchParams?: URLSearchParams,
): Record<string, string> => {
  const routeParams: Record<string, string> = {};
  if (searchParams) {
    for (const [key, value] of searchParams.entries()) {
      if (value.trim().length > 0) {
        routeParams[key] = value.trim();
      }
    }
  }
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string' && value.trim().length > 0 && key !== '*') {
      routeParams[key] = value.trim();
    }
  }

  const splat = typeof params['*'] === 'string' ? params['*'].trim() : '';
  if (splat.length > 0) {
    const segments = splat.split('/').map((part) => part.trim()).filter(Boolean);
    const editIndex = segments.lastIndexOf('edit');
    const isNestedEditorPath = editIndex >= 0 && editIndex < segments.length - 1;
    const isDirectRecordPath = segments.length === 1;
    const recordId = isNestedEditorPath || isDirectRecordPath ? segments.at(-1) : undefined;
    if (recordId) {
      routeParams.id = recordId;
      routeParams.editSlug = splat;
    }
  }

  return routeParams;
};

export const DesignerPublishedPage: React.FC<DesignerPublishedPageProps> = ({ slug }) => {
  const { currentUser, isLoading: authLoading } = useAuth();
  const params = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const activePageKey = useOptionalActiveStudioPageKey();
  const routeParams = React.useMemo(() => {
    const built = buildRouteParamsFromRouter(params as Record<string, string | undefined>, searchParams);
    delete built[ENDO_FORM_QUERY_PARAM];
    return built;
  }, [params, searchParams]);

  React.useEffect(() => {
    if (activePageKey !== 'vertical-members-all') {
      return;
    }
  let removed = false;
    const next = new URLSearchParams(searchParams);
    for (const key of [...next.keys()]) {
      if (key.startsWith('dc_')) {
        next.delete(key);
        removed = true;
      }
    }
    if (!removed) {
      return;
    }
    setSearchParams(next, { replace: true });
  }, [activePageKey, searchParams, setSearchParams]);

  // #31 (decision 18) — "Open the form" from a chat form offer: take the hand-off once, drop the
  // id from the URL, and let the CRUD Set whose form calls its endpoint open pre-filled.
  const endoFormId = searchParams.get(ENDO_FORM_QUERY_PARAM);
  const [endoFormHandoff, setEndoFormHandoff] = React.useState<EndoFormHandoff | null>(null);
  const takenEndoFormId = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!endoFormId || takenEndoFormId.current === endoFormId) {
      return;
    }
    takenEndoFormId.current = endoFormId;
    const handoff = takeEndoFormHandoff(endoFormId);
    setEndoFormHandoff(handoff && (!activePageKey || handoff.pageKey === activePageKey) ? handoff : null);
    const next = new URLSearchParams(searchParams);
    next.delete(ENDO_FORM_QUERY_PARAM);
    setSearchParams(next, { replace: true });
  }, [activePageKey, endoFormId, searchParams, setSearchParams]);

  const routeParamsWithoutDashboardBookmark = React.useMemo(() => {
    if (activePageKey !== 'vertical-members-all') {
      return routeParams;
    }
    const filtered: Record<string, string> = {};
    for (const [key, value] of Object.entries(routeParams)) {
      if (!key.startsWith('dc_')) {
        filtered[key] = value;
      }
    }
    return filtered;
  }, [activePageKey, routeParams]);

  useDesignerPublishedShellHeader({
    enabled: Boolean(routeParams.id && routeParams.editSlug),
    editSlug: routeParams.editSlug,
  });

  const parsed = parsePinnedDesignerLoaderRef(slug);
  const draftQuery = useQuery({
    queryKey: componentDesignerQueryKeys.publishedPage(
      `${parsed.componentPath}@v${parsed.publishedVersion ?? 'current'}`,
    ),
    queryFn: ({ signal }) => loadPublishedDesignerPageDraft(slug, { signal }),
    enabled: parsed.componentPath.trim().length > 0,
    staleTime: 60_000,
    retry: designerPublishedPageQueryRetry,
    retryDelay: designerPublishedPageQueryRetryDelay,
  });

  useComponentUsageHitOnce(
    parsed.componentPath,
    parsed.componentPath,
    'designer',
    Boolean(draftQuery.data),
  );

  // Prefer cached data over a full-route loading cover when navigating between
  // cached Designer pages.
  if (shouldShowDesignerPublishedDraftLoading({
    authLoading,
    hasDraftData: Boolean(draftQuery.data),
    isPending: draftQuery.isPending,
    isFetching: draftQuery.isFetching,
  })) {
    return <AppRouteLoading variant="embedded" />;
  }

  if (draftQuery.isError && !isAbortError(draftQuery.error)) {
    const message = formatQueryError(draftQuery.error, 'Failed to load published layout.');
    return (
      <div className="flex min-h-[240px] items-center justify-center p-6">
        <div className="rounded-xl border border-rose-200 bg-white px-5 py-4 text-sm text-rose-700">
          Designer layout <span className="font-semibold">{parsed.componentPath}</span> is not available.
          <p className="mt-2 text-xs text-rose-600">{message}</p>
        </div>
      </div>
    );
  }

  if (!draftQuery.data) {
    return <AppRouteLoading variant="embedded" />;
  }

  // Mount grid hydration only after auth snapshot is stable (avoids anonymous→user re-fetch stall).
  if (!currentUser) {
    return <AppRouteLoading variant="embedded" />;
  }

  if (parsed.componentPath === MEMBER_DOSSIER_DESIGNER_COMPONENT_PATH) {
    return (
      <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden animate-in fade-in duration-150">
        <MemberDossierDesignerPublishedShell />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden animate-in fade-in duration-150">
      <Suspense fallback={<AppRouteLoading variant="embedded" />}>
        <EndoFormHandoffProvider handoff={endoFormHandoff}>
          <DesignerDocumentPreview
            key={`${parsed.componentPath}@v${parsed.publishedVersion ?? 'current'}`}
            document={draftQuery.data.document}
            bindingDefinitions={draftQuery.data.bindingDefinitions ?? EMPTY_BINDING_DEFINITIONS}
            interactive
            layoutMode="shell"
            routeParams={routeParamsWithoutDashboardBookmark}
            authUser={currentUser}
          />
        </EndoFormHandoffProvider>
      </Suspense>
    </div>
  );
};
