import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { AuthSession } from '@arena/shared';
import { useServices } from '../../services/ServicesContext';

interface AuthContextValue {
  session: AuthSession | null;
  login(registrationId: string): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { auth } = useServices();
  const [session, setSession] = useState<AuthSession | null>(() => auth.restore());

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

  const value = useMemo(() => ({ session, login, logout }), [session, login, logout]);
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
