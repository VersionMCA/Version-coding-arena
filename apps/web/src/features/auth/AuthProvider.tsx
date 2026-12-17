import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthSession } from '@arena/shared';
import { useServices } from '../../services/ServicesContext';

interface AuthContextValue {
  session: AuthSession | null;
  login(registrationId: string): Promise<void>;
  enter(displayName: string, registrationId: string): Promise<void>;
  adminLogin(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { auth } = useServices();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [checking, setChecking] = useState(true);
  const [issue, setIssue] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setChecking(true);
    setIssue('');
    Promise.resolve(auth.restore()).then(value => { if (active) setSession(value); })
      .catch((err: unknown) => { if (active) setIssue(err instanceof Error ? err.message : 'Cannot verify session.'); })
      .finally(() => { if (active) setChecking(false); });
    const unsubscribe = auth.onSignedOut?.(() => setSession(null));
    return () => { active = false; unsubscribe?.(); };
  }, [auth, attempt]);
  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => setSession(null), Math.max(0, Date.parse(session.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);

  const login = useCallback(
    async (registrationId: string) => {
      setSession(await auth.login(registrationId));
    },
    [auth],
  );
  const logout = useCallback(async () => {
    await auth.logout();
    setSession(null);
  }, [auth]);
  const adminLogin = useCallback(async (username: string, password: string) => { setSession(await auth.adminLogin(username, password)); }, [auth]);
  const enter = useCallback(async (displayName: string, registrationId: string) => { setSession(await auth.enter(displayName, registrationId)); }, [auth]);

  const value = useMemo(() => ({ session, login, enter, adminLogin, logout }), [session, login, enter, adminLogin, logout]);
  if (checking) return <p role="status" className="p-4 text-dim">Checking session…</p>;
  if (issue) return <p role="alert" className="p-4">{issue} <button className="btn" onClick={() => setAttempt(a => a + 1)}>Retry</button></p>;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}

export function useSession(): AuthSession {
  const { session } = useAuth();
  if (!session) throw new Error('useSession requires an authenticated route.');
  return session;
}
