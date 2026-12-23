import { useMemo } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { useAppBootQuery } from '../../../shared/api/queries/boot';
import type { FeedbackCapabilities } from '../../../shared/api/contracts/feedback/types';
import { DEFAULT_PLATFORM_FEEDBACK_POLICY } from '../../../shared/api/contracts/feedback/constants';
import { resolveFeedbackCapabilities } from '../../../shared/lib/feedback/feedbackAccessPolicy';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { useOptionalActiveStudioPageKey } from '../../../shared/context/ActiveStudioPageKeyContext';

const DISABLED_CAPABILITIES: FeedbackCapabilities = {
  canSubmit: false,
  canViewInbox: false,
  canTriage: false,
  canApproveExecution: false,
  canManageDelivery: false,
  canAcceptDelivery: false,
  showPageToolbar: false,
  showCommentAdd: false,
  showCommentList: false,
  showShellHeader: false,
  showShellFab: false,
};

export function useFeedbackAccess(pageKey?: string | null): FeedbackCapabilities {
  const bootQuery = useAppBootQuery();
  const { currentUser } = useAuth();
  const viewportTier = useViewportTier();
  const activePageKey = useOptionalActiveStudioPageKey();
  const resolvedPageKey = pageKey ?? activePageKey;

  return useMemo(() => {
    const policy = bootQuery.data?.feedbackPolicy;
    if (!policy?.enabled) {
      return DISABLED_CAPABILITIES;
    }
    const fullPolicy = {
      ...DEFAULT_PLATFORM_FEEDBACK_POLICY,
      ...policy,
      roleAccess: policy.roleAccess ?? DEFAULT_PLATFORM_FEEDBACK_POLICY.roleAccess,
    };
    const roles = currentUser?.roles?.length
      ? currentUser.roles
      : currentUser?.role
        ? [currentUser.role]
        : [];
    return resolveFeedbackCapabilities(
      fullPolicy,
      { roles, userId: currentUser?.id ?? null },
      { pageKey: resolvedPageKey, viewportTier },
    );
  }, [bootQuery.data?.feedbackPolicy, currentUser, resolvedPageKey, viewportTier]);
}