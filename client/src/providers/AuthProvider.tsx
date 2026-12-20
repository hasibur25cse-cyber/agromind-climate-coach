import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMe, queryKeys } from '@/api/hooks';
import { api } from '@/api/endpoints';
import { setUnauthorizedHandler } from '@/lib/api';
import { clearOfflineCache } from '@/lib/offlineCache';
import type { AuthPayload, LoginInput, RegisterInput, User } from '@/api/types';

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<AuthPayload>;
  register: (input: RegisterInput) => Promise<AuthPayload>;
  logout: () => Promise<void>;
  refresh: () => Promise<unknown>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const publicMarketingRoutes = ['/', '/about-ai', '/terms', '/privacy', '/403', '/offline'];
const sessionHintKey = 'agromind-session';

function hasSessionHint() {
  try {
    return localStorage.getItem(sessionHintKey) === '1';
  } catch {
    return false;
  }
}

function setSessionHint(active: boolean) {
  try {
    if (active) localStorage.setItem(sessionHintKey, '1');
    else localStorage.removeItem(sessionHintKey);
  } catch {
    // Storage can be unavailable in private mode; auth still works for this session.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const skipAuthCheck = publicMarketingRoutes.includes(pathname);
  const meQuery = useMe(!skipAuthCheck || hasSessionHint());

  // Identity change (login/register/logout/session expiry) must drop the
  // previous user's cached queries AND offline copies, or the next user
  // on this phone sees the previous farmer's farms and advice context.
  const clearUserCaches = useCallback(() => {
    clearOfflineCache();
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSessionHint(false);
      clearUserCaches();
      queryClient.setQueryData(queryKeys.me, null);
    });
    return () => setUnauthorizedHandler(null);
  }, [queryClient, clearUserCaches]);

  const loginMutation = useMutation({
    mutationFn: (input: LoginInput) => api.auth.login(input),
    onSuccess: (payload) => {
      setSessionHint(true);
      clearUserCaches();
      queryClient.setQueryData(queryKeys.me, payload.user);
    },
  });

  const registerMutation = useMutation({
    mutationFn: (input: RegisterInput) => api.auth.register(input),
    onSuccess: (payload) => {
      setSessionHint(true);
      clearUserCaches();
      queryClient.setQueryData(queryKeys.me, payload.user);
    },
  });

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } finally {
      setSessionHint(false);
      clearUserCaches();
      queryClient.setQueryData(queryKeys.me, null);
    }
  }, [queryClient, clearUserCaches]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: meQuery.data ?? null,
      isLoading: meQuery.isPending,
      isAuthenticated: Boolean(meQuery.data),
      login: loginMutation.mutateAsync,
      register: registerMutation.mutateAsync,
      logout,
      refresh: meQuery.refetch,
    }),
    [meQuery.data, meQuery.isPending, meQuery.refetch, loginMutation.mutateAsync, registerMutation.mutateAsync, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}

/** Non-throwing variant for components that also render outside the
 *  auth tree (tests, public previews); null when no provider/user. */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
