import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiClient } from './apiClient';
import type { Result, Session } from '../types/contracts';

interface LegacySessionContextValue {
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

const LegacySessionContext = createContext<LegacySessionContextValue | null>(
  null,
);

export function LegacySessionProvider({
  children,
}: {
  children: ReactNode;
}) {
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
    <LegacySessionContext.Provider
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
    </LegacySessionContext.Provider>
  );
}

export function useLegacySession(): LegacySessionContextValue {
  const ctx = useContext(LegacySessionContext);
  if (!ctx) {
    throw new Error(
      'useLegacySession must be used inside LegacySessionProvider',
    );
  }
  return ctx;
}
