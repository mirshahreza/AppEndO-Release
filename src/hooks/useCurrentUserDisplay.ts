import { useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useClientContext } from '../contexts/ClientContextContext';
import {
  getShellIdentityExtension,
  type ShellAccountIdentity,
  type ShellAccountIdentityInput,
} from '../app/platform/clientVerticalExtension';
import { resolveShellIdentityDisplay } from '../shared/sessionContext/resolveShellIdentityDisplay';

/** Generic account line: platform username, then email. A vertical replaces it through the shell identity extension. */
const useDefaultAccountIdentity = ({
  identityUsername,
  identityEmail,
  isAuthenticated,
}: ShellAccountIdentityInput): ShellAccountIdentity => useMemo(() => {
  const username = identityUsername?.trim() || null;
  const email = identityEmail?.trim() || null;
  return {
    headerAccountSubtitle: isAuthenticated ? username ?? email ?? '' : '',
    profileUsername: username,
    profileEmail: email,
  };
}, [identityEmail, identityUsername, isAuthenticated]);

/**
 * Shell identity from clientContext — header and profile drawer share this path.
 * Prefers first name / last name / profile image from session context.
 */
export function useCurrentUserDisplay() {
  const { currentUser, isAuthenticated } = useAuth();
  const { clientContext } = useClientContext();

  const identity = useMemo(() => {
    if (!isAuthenticated) {
      return resolveShellIdentityDisplay({}, { fallbackUserId: null });
    }
    return resolveShellIdentityDisplay(clientContext, {
      fallbackUserId: currentUser?.id ?? null,
    });
  }, [clientContext, currentUser?.id, isAuthenticated]);

  const useAccountIdentity = getShellIdentityExtension()?.useAccountIdentity ?? useDefaultAccountIdentity;
  const { headerAccountSubtitle, profileUsername, profileEmail } = useAccountIdentity({
    clientContext,
    identityUsername: identity.username,
    identityEmail: identity.email,
    isAuthenticated,
  });

  const profile = useMemo(() => {
    if (!isAuthenticated || identity.id == null) return null;
    return {
      id: identity.id,
      username: profileUsername ?? '',
      email: profileEmail,
      firstname: identity.firstname,
      lastname: identity.lastname,
      company_name: identity.company_name,
      person_type_code: identity.person_type_code,
      has_profile_image: identity.has_profile_image,
      has_profile_image_xs: identity.has_profile_image_xs,
      profile_updated_at: identity.profile_updated_at,
    };
  }, [identity, isAuthenticated, profileEmail, profileUsername]);

  return {
    currentUser,
    profile,
    displayName: isAuthenticated ? identity.displayName : 'User',
    avatarXs: isAuthenticated ? identity.avatarXs : null,
    avatarFull: isAuthenticated ? identity.avatarXs : null,
    avatarInitial: isAuthenticated ? identity.avatarInitial : '?',
    /** Shell header line under display name — platform username (not RBAC role). */
    headerAccountSubtitle,
    primaryRole: currentUser?.role || '',
    roles: currentUser?.roles ?? [],
  };
}
