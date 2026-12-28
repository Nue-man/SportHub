import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  exchangeCode,
  loadStoredSession,
  performLogout,
  refreshSession,
  startLogin,
  startRegister,
  type OidcSession,
} from './oidc';
import type { AppRole } from '../types';

interface AuthContextValue {
  session: OidcSession | null;
  isAuthenticated: boolean;
  primaryRole: AppRole | null;
  hasRole: (...roles: AppRole[]) => boolean;
  login: (returnTo?: string) => Promise<void>;
  register: () => Promise<void>;
  logout: () => void;
  completeCallback: (code: string, state: string | null) => Promise<{ session: OidcSession; returnTo: string | null }>;
  getValidAccessToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<OidcSession | null>(() => loadStoredSession());
  const sessionRef = useRef<OidcSession | null>(session);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const getValidAccessToken = useCallback(async (): Promise<string | null> => {
    const current = sessionRef.current;
    if (!current) return null;
    // Refresh if within 30s of expiry
    if (Date.now() < current.expiresAt - 30_000) {
      return current.accessToken;
    }
    const refreshed = await refreshSession(current);
    setSession(refreshed);
    sessionRef.current = refreshed;
    return refreshed?.accessToken ?? null;
  }, []);

  const completeCallback = useCallback(async (code: string, state: string | null) => {
    const result = await exchangeCode(code, state);
    setSession(result.session);
    sessionRef.current = result.session;
    return result;
  }, []);

  const hasRole = useCallback(
    (...roles: AppRole[]) => {
      if (!session) return false;
      return roles.some((role) => session.roles.includes(role));
    },
    [session],
  );

  const primaryRole: AppRole | null = useMemo(() => {
    if (!session) return null;
    if (session.roles.includes('ADMIN')) return 'ADMIN';
    if (session.roles.includes('RECEPTIONIST')) return 'RECEPTIONIST';
    if (session.roles.includes('MEMBER')) return 'MEMBER';
    return null;
  }, [session]);

  const value: AuthContextValue = useMemo(
    () => ({
      session,
      isAuthenticated: Boolean(session),
      primaryRole,
      hasRole,
      login: startLogin,
      register: startRegister,
      logout: () => performLogout(sessionRef.current),
      completeCallback,
      getValidAccessToken,
    }),
    [session, primaryRole, hasRole, completeCallback, getValidAccessToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
