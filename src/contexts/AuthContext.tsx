import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  apiGet,
  apiPost,
  registerAuthFailureListener,
  restoreBrowserSession,
} from '../shared/api/client';
import type { SessionContextMap } from '../shared/api/contracts/attributes/types';
import { clientContextHasShellIdentity } from '../shared/api/contracts/settings/sessionContext';
import { resetProfileQueriesOnAuthChange } from '../shared/api/queries/profile';
import { resetAiChatHistoryQueriesOnAuthChange } from '../shared/api/queries/aiChatHistory';
import { dataSourcesQueryKeys } from '../shared/api/queries/dataSourcesQueryKeys';
import { serverFunctionsQueryKeys } from '../shared/api/queries/serverFunctionsQueryKeys';
import {
  clearClientContextStorage,
  persistClientContextToStorage,
  readClientContextFromStorage,
  setClientContextSnapshot,
} from '../shared/sessionContext/sessionContextStore';
import { ClientContextProvider } from './ClientContextContext';
import { resetEndoSessionSurface } from '../shared/ui/shell/resetEndoSessionSurface';
import { setBootAuthSnapshot } from '../shared/api/queries/bootSession';
import { ensureSignedInBoot } from '../shared/api/queries/boot';
import { getPublicPortalExtension, getShellIdentityExtension } from '../app/platform/clientVerticalExtension';
import { clearUiContextChatSessionStores } from '../shared/lib/uiContextChatSessionStore';

const resetVerticalShellIdentityQueries = (client: QueryClient) => {
  getShellIdentityExtension()?.resetQueriesOnAuthChange(client);
};

const invalidateEdgeCatalogQueries = (client: QueryClient) => {
  void client.invalidateQueries({ queryKey: dataSourcesQueryKeys.all });
  void client.invalidateQueries({ queryKey: serverFunctionsQueryKeys.catalog() });
};

interface AuthContextType {
  isAuthenticated: boolean;
  isLoading: boolean;
  currentUser: { id: number; email: string; role: string; roles: string[] } | null;
  /** #437 — signed in, but only the change-password screen is allowed until the password is changed. */
  mustChangePassword: boolean;
  login: (identifier: string, password: string, otp?: { challengeId: number; otpCode: string }) => Promise<{ success: boolean; error?: string; errorKey?: string; requiresOtp?: boolean; challengeId?: number; message?: string; maskedTarget?: string; secondFactor?: boolean }>;
  loginAs: (userId: number) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

type AuthUserPayload = {
  id: number | string;
  email: string;
  role?: string;
  roles?: unknown[];
};

type AuthSessionResponse = {
  success?: boolean;
  requiresOtp?: boolean;
  /** The code of the authenticator app is asked, not one sent by email. */
  secondFactor?: boolean;
  challengeId?: number;
  message?: string;
  maskedTarget?: string;
  user?: AuthUserPayload;
  clientContext?: SessionContextMap;
  error?: string;
  /** Translation key for `error`; the page shows this, never the English `error` text. */
  errorKey?: string;
  code?: string;
  mustChangePassword?: boolean;
};

/** Translation key for a failed sign-in: the server's own key, else one picked from the HTTP status. */
const loginFailureErrorKey = (status: number, data: AuthSessionResponse): string => {
  if (typeof data.errorKey === 'string' && data.errorKey.startsWith('auth.public.')) {
    return data.errorKey;
  }
  if (status === 429) {
    return 'auth.public.tooManyLoginAttempts';
  }
  if (status === 401 || status === 404) {
    return 'auth.public.invalidCredentials';
  }
  return 'auth.public.loginFailed';
};

type AuthContextResponse = {
  success?: boolean;
  clientContext?: SessionContextMap;
};

const EMPTY_CLIENT_CONTEXT: SessionContextMap = {};

const mapAuthUser = (user?: AuthUserPayload | null) => {
  if (!user) {
    return null;
  }

  return {
    id: Number(user.id),
    email: String(user.email),
    role: String(user.role ?? ''),
    roles: Array.isArray(user.roles)
      ? user.roles.map((role) => String(role).toUpperCase()).filter(Boolean)
      : user.role
        ? [String(user.role).toUpperCase()]
        : [],
  };
};

const mapClientContext = (context?: SessionContextMap | null): SessionContextMap =>
  context && typeof context === 'object' ? context : EMPTY_CLIENT_CONTEXT;

const isEmptyClientContext = (context: SessionContextMap): boolean =>
  Object.keys(context).length === 0;

const fetchAuthContextFallback = async (): Promise<SessionContextMap> => {
  const { data, response } = await apiGet<AuthContextResponse>('/api/auth/context');
  if (!response.ok) {
    return EMPTY_CLIENT_CONTEXT;
  }
  return mapClientContext(data.clientContext);
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const queryClient = useQueryClient();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [currentUser, setCurrentUser] = useState<{ id: number; email: string; role: string; roles: string[] } | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [clientContext, setClientContext] = useState<SessionContextMap>(() => {
    const cached = readClientContextFromStorage();
    if (cached) {
      setClientContextSnapshot(cached);
      return cached;
    }
    return EMPTY_CLIENT_CONTEXT;
  });

  useEffect(() => registerAuthFailureListener(() => {
    clearClientContextStorage();
    setCurrentUser(null);
    setMustChangePassword(false);
    setClientContext(EMPTY_CLIENT_CONTEXT);
    setIsAuthenticated(false);
    resetEndoSessionSurface();
    resetProfileQueriesOnAuthChange(queryClient);
    resetVerticalShellIdentityQueries(queryClient);
    resetAiChatHistoryQueriesOnAuthChange(queryClient);
  }), [queryClient]);

  useEffect(() => {
    setClientContextSnapshot(clientContext);
  }, [clientContext]);

  const applyClientContext = useCallback((context?: SessionContextMap | null) => {
    const mapped = mapClientContext(context);
    setClientContext(mapped);
    persistClientContextToStorage(mapped);
    return mapped;
  }, []);

  const patchClientContext = useCallback((patch: SessionContextMap) => {
    setClientContext((previous) => {
      const next = { ...previous, ...patch };
      persistClientContextToStorage(next);
      return next;
    });
  }, []);

  const resolveClientContextAfterAuth = useCallback(async (context?: SessionContextMap | null) => {
    const mapped = applyClientContext(context);
    if (isEmptyClientContext(mapped) || !clientContextHasShellIdentity(mapped)) {
      const fallback = await fetchAuthContextFallback();
      if (!isEmptyClientContext(fallback)) {
        applyClientContext(fallback);
      }
    }
  }, [applyClientContext]);

  const clearAuthState = useCallback(() => {
    clearClientContextStorage();
    setCurrentUser(null);
    setMustChangePassword(false);
    setClientContext(EMPTY_CLIENT_CONTEXT);
    setIsAuthenticated(false);
    resetEndoSessionSurface();
  }, []);

  const checkSession = useCallback(async () => {
    try {
      const cachedContext = readClientContextFromStorage();
      if (cachedContext) {
        setClientContext(cachedContext);
        setClientContextSnapshot(cachedContext);
      }

      const session = await restoreBrowserSession();
      if (session.status === 'anonymous') {
        clearAuthState();
        return;
      }

      const signedIn = mapAuthUser(session.me.user);
      setCurrentUser(signedIn);
      if (session.me.mustChangePassword === true) {
        // #437 — every other route answers 403 until the password is changed: skip the signed-in boot.
        setMustChangePassword(true);
        setIsAuthenticated(true);
        return;
      }
      setMustChangePassword(false);
      await ensureSignedInBoot(queryClient, signedIn);
      setIsAuthenticated(true);
      await resolveClientContextAfterAuth(session.me.clientContext as SessionContextMap | undefined);
    } catch {
      clearAuthState();
    } finally {
      setIsLoading(false);
    }
  }, [applyClientContext, clearAuthState, queryClient, resolveClientContextAfterAuth]);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  useEffect(() => {
    if (isLoading) return;
    setBootAuthSnapshot(isAuthenticated ? currentUser : null, 'restore', queryClient);
  }, [currentUser, isAuthenticated, isLoading, queryClient]);

  const login = useCallback(async (
    identifier: string,
    password: string,
    otp?: { challengeId: number; otpCode: string },
  ) => {
    try {
      const payload = otp
        ? { identifier, password, challengeId: otp.challengeId, otpCode: otp.otpCode }
        : { identifier, password, email: identifier.includes('@') ? identifier : undefined };

      const { data, response } = await apiPost<AuthSessionResponse>('/api/auth/login', payload);

      if (response.ok && data.success && data.requiresOtp) {
        return {
          success: false,
          requiresOtp: true,
          secondFactor: data.secondFactor === true,
          challengeId: data.challengeId,
          message: data.message,
          maskedTarget: data.maskedTarget,
        };
      }

      if (response.ok && data.success && data.user) {
        const signedIn = mapAuthUser(data.user);
        setCurrentUser(signedIn);
        if (data.mustChangePassword === true) {
          // #437 — only the change-password screen until the password is changed.
          setMustChangePassword(true);
          setIsAuthenticated(true);
          return { success: true };
        }
        setMustChangePassword(false);
        await ensureSignedInBoot(queryClient, signedIn);
        await resolveClientContextAfterAuth(data.clientContext);
        setIsAuthenticated(true);
        resetProfileQueriesOnAuthChange(queryClient);
    resetVerticalShellIdentityQueries(queryClient);
        resetAiChatHistoryQueriesOnAuthChange(queryClient);
        invalidateEdgeCatalogQueries(queryClient);
        return { success: true };
      }

      return {
        success: false,
        error: typeof data.error === 'string' && data.error.trim()
          ? data.error
          : 'Invalid credentials. Please try again.',
        errorKey: loginFailureErrorKey(response.status, data),
      };
    } catch (error) {
      console.error('Login failed', error);
      return { success: false, error: 'Login failed. Please try again.', errorKey: 'auth.public.loginFailed' };
    }
  }, [queryClient, resolveClientContextAfterAuth]);

  const loginAs = useCallback(async (userId: number) => {
    try {
      const { data } = await apiPost<AuthSessionResponse>(`/api/auth/login-as/${userId}`);

      if (data.success && data.user) {
        const signedIn = mapAuthUser(data.user);
        setCurrentUser(signedIn);
        setMustChangePassword(false);
        await ensureSignedInBoot(queryClient, signedIn);
        await resolveClientContextAfterAuth(data.clientContext);
        setIsAuthenticated(true);
        resetProfileQueriesOnAuthChange(queryClient);
    resetVerticalShellIdentityQueries(queryClient);
        resetAiChatHistoryQueriesOnAuthChange(queryClient);
        invalidateEdgeCatalogQueries(queryClient);
        return true;
      }

      return false;
    } catch {
      return false;
    }
  }, [queryClient, resolveClientContextAfterAuth]);

  const logout = useCallback(async () => {
    try {
      await apiPost('/api/auth/logout');
    } catch {
      // Best effort logout
    }
    clearUiContextChatSessionStores();
    clearAuthState();
    setBootAuthSnapshot(null, 'change', queryClient);
    resetProfileQueriesOnAuthChange(queryClient);
    if (typeof window !== 'undefined') {
      const next = getPublicPortalExtension()?.resolveLogoutPath(window.location.pathname) ?? '/login';
      if (import.meta.env.DEV) {
        try {
          sessionStorage.removeItem('appendo-dev-tab-warm');
          sessionStorage.removeItem('appendo-dev-shell-chrome-revealed');
        } catch {
          // Ignore storage failures on logout navigation.
        }
      }
      if (window.location.pathname !== next) {
        window.location.assign(next);
      }
    }
    resetVerticalShellIdentityQueries(queryClient);
    resetAiChatHistoryQueriesOnAuthChange(queryClient);
  }, [clearAuthState, queryClient]);

  const refreshSession = useCallback(async () => {
    await checkSession();
  }, [checkSession]);

  const value = useMemo(
    () => ({
      isAuthenticated,
      isLoading,
      currentUser,
      mustChangePassword,
      login,
      loginAs,
      logout,
      refreshSession,
    }),
    [currentUser, isAuthenticated, isLoading, login, loginAs, logout, mustChangePassword, refreshSession],
  );

  return (
    <AuthContext.Provider value={value}>
      <ClientContextProvider clientContext={clientContext} patchClientContext={patchClientContext}>
        {children}
      </ClientContextProvider>
    </AuthContext.Provider>
  );
};

export { useClientContext, usePatchClientContext } from './ClientContextContext';

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
