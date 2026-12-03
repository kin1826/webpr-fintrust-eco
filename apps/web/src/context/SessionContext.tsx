import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiClient } from '../services/apiClient';
import type { Result, Session } from '../types/contracts';

interface SessionContextValue {
  session: Session | null;
  loading: boolean;
  refreshSession: () => Promise<void>;
  selectAccount: (
    userId: string,
    orgId?: string | null,
  ) => Promise<Result<Session>>;
  signOut: () => Promise<Result<null>>;
  resetDemo: () => Promise<Result<null>>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    const res = await apiClient.auth.getSession();
    if (res.ok) {
      setSession(res.data);
    } else {
      setSession(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const selectAccount = useCallback(
    async (userId: string, orgId?: string | null) => {
      const res = await apiClient.auth.selectAccount(userId, orgId);
      if (res.ok) {
        setSession(res.data);
      }
      return res;
    },
    [],
  );

  const signOut = useCallback(async () => {
    const res = await apiClient.auth.signOut();
    if (res.ok) {
      setSession(null);
    }
    return res;
  }, []);

  const resetDemo = useCallback(async () => {
    const res = await apiClient.demo.reset();
    if (res.ok) {
      setSession(null);
    }
    return res;
  }, []);

  return (
    <SessionContext.Provider
      value={{
        session,
        loading,
        refreshSession,
        selectAccount,
        signOut,
        resetDemo,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession must be used inside SessionProvider');
  }
  return ctx;
}
