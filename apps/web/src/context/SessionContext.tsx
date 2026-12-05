import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { v2AuthClient } from '../services/v2AuthClient';
import {
  V2_BROADCAST_CHANNEL,
  V2_SYNC_STORAGE_KEY,
  clearUserScopedCaches,
  readStoredAuthToken,
  readUserWorkspaceCache,
  writeUserWorkspaceCache,
  type V2AuthSyncEvent,
} from '../services/v2SessionCache';
import type {
  AuthV2TransportMode,
  V2Credentials,
  V2LoginResponse,
  V2Organization,
  V2RegisterLenderInput,
  V2Registration,
  V2Result,
  V2SampleAccount,
  V2Session,
} from '../types/v2Auth';

export type RegisterLenderOutcome =
  | { stage: 'register'; result: V2Result<V2Registration> }
  | {
      stage: 'loginAfterRegister';
      registration: V2Registration;
      result: V2Result<V2LoginResponse>;
    }
  | {
      stage: 'complete';
      registration: V2Registration;
      result: V2Result<V2LoginResponse>;
    };

interface SessionContextValue {
  session: V2Session | null;
  loading: boolean;
  expiresAt: string | null;
  sessionEpoch: number;
  sessionError: string | null;
  sessionNotice: string | null;
  cachedOrganization: V2Organization | null;
  authMode: AuthV2TransportMode;
  sampleAccounts: V2SampleAccount[];
  refreshSession: () => Promise<void>;
  login: (credentials: V2Credentials) => Promise<V2Result<V2LoginResponse>>;
  registerLenderOwner: (
    input: V2RegisterLenderInput,
  ) => Promise<RegisterLenderOutcome>;
  signOut: () => Promise<V2Result<null>>;
  clearSessionNotice: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<V2Session | null>(null);
  const [loading, setLoading] = useState<boolean>(() =>
    Boolean(readStoredAuthToken()),
  );
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [cachedOrganization, setCachedOrganization] =
    useState<V2Organization | null>(null);

  const activeUserIdRef = useRef<string | null>(null);
  activeUserIdRef.current = session?.userId ?? null;

  const sampleAccounts = v2AuthClient.listSampleAccounts();

  const applyUnauthenticatedState = useCallback(
    (notice: string | null, errorMsg: string | null = null) => {
      setSession(null);
      setExpiresAt(null);
      setCachedOrganization(null);
      setSessionError(errorMsg);
      if (notice !== null) {
        setSessionNotice(notice);
      }
      setSessionEpoch((n) => n + 1);
    },
    [],
  );

  const refreshSession = useCallback(async () => {
    setSessionError(null);
    const stored = readStoredAuthToken();
    const res = await v2AuthClient.getSession();

    if (res.ok) {
      if (!res.data) {
        if (activeUserIdRef.current !== null) {
          applyUnauthenticatedState(null, null);
        } else {
          setSession(null);
          setExpiresAt(null);
          setCachedOrganization(null);
        }
        setLoading(false);
        return;
      }

      const prevUserId = activeUserIdRef.current;
      const nextSession = res.data;
      const userCache = readUserWorkspaceCache(nextSession.userId);
      setSession(nextSession);
      setExpiresAt(stored?.expiresAt ?? null);
      setCachedOrganization(userCache?.organization ?? null);
      setSessionError(null);
      if (prevUserId !== nextSession.userId) {
        setSessionEpoch((n) => n + 1);
      }
      setLoading(false);
      return;
    }

    if (
      res.error.code === 'UNAUTHENTICATED' ||
      res.error.code === 'FORBIDDEN'
    ) {
      applyUnauthenticatedState(res.error.message, null);
    } else {
      // Fail-closed: do not keep stale authenticated UI during backend/DB outage
      setSession(null);
      setExpiresAt(null);
      setCachedOrganization(null);
      setSessionError(res.error.message);
      setSessionEpoch((n) => n + 1);
    }
    setLoading(false);
  }, [applyUnauthenticatedState]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  // Expiration timer based on active access token's expiresAt
  useEffect(() => {
    if (!session || !expiresAt) return;
    const ms = Date.parse(expiresAt) - Date.now();
    const expireNow = () => {
      clearUserScopedCaches({
        broadcast: true,
        reason: 'EXPIRED',
        nextUserId: null,
      });
      applyUnauthenticatedState(
        'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      );
    };

    if (Number.isNaN(ms) || ms <= 0) {
      expireNow();
      return;
    }
    const boundedMs = Math.min(ms, 2_147_483_647);
    const timer = window.setTimeout(expireNow, boundedMs);
    return () => window.clearTimeout(timer);
  }, [session, expiresAt, applyUnauthenticatedState]);

  // Cross-tab sync + BFCache back-forward re-validation
  useEffect(() => {
    const handleSyncEvent = (event: V2AuthSyncEvent | null) => {
      if (!event) return;
      if (event.type === 'LOGOUT') {
        clearUserScopedCaches({ broadcast: false });
        applyUnauthenticatedState(
          'Phiên đã đăng xuất từ một tab hoặc cửa sổ khác.',
        );
        return;
      }
      if (event.type === 'EXPIRED') {
        clearUserScopedCaches({ broadcast: false });
        applyUnauthenticatedState(
          'Phiên đăng nhập đã hết hạn hoặc bị thu hồi.',
        );
        return;
      }
      if (
        event.type === 'USER_CHANGED' &&
        activeUserIdRef.current &&
        event.userId &&
        event.userId !== activeUserIdRef.current
      ) {
        clearUserScopedCaches({ broadcast: false });
        applyUnauthenticatedState(
          'Tài khoản đã được thay đổi ở một tab khác. Vui lòng đăng nhập lại trong tab này.',
        );
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key !== V2_SYNC_STORAGE_KEY || !e.newValue) return;
      try {
        handleSyncEvent(JSON.parse(e.newValue) as V2AuthSyncEvent);
      } catch {
        // Ignore malformed cross-tab payload
      }
    };

    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void refreshSession();
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onPageShow);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof window.BroadcastChannel !== 'undefined') {
        channel = new window.BroadcastChannel(V2_BROADCAST_CHANNEL);
        channel.onmessage = (msg) => {
          handleSyncEvent(msg.data as V2AuthSyncEvent);
        };
      }
    } catch {
      // Ignore BroadcastChannel unavailability
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', onPageShow);
      channel?.close();
    };
  }, [applyUnauthenticatedState, refreshSession]);

  const login = useCallback(async (credentials: V2Credentials) => {
    setSessionError(null);
    setSessionNotice(null);
    const res = await v2AuthClient.login(credentials);
    if (res.ok) {
      const userCache = readUserWorkspaceCache(res.data.session.userId);
      setSession(res.data.session);
      setExpiresAt(res.data.expiresAt);
      setCachedOrganization(userCache?.organization ?? null);
      setSessionError(null);
      setSessionNotice(null);
      setSessionEpoch((n) => n + 1);
    }
    return res;
  }, []);

  const registerLenderOwner = useCallback(
    async (input: V2RegisterLenderInput): Promise<RegisterLenderOutcome> => {
      setSessionError(null);
      setSessionNotice(null);
      const regRes = await v2AuthClient.register(input);
      if (!regRes.ok) {
        return { stage: 'register', result: regRes };
      }

      const loginRes = await v2AuthClient.login(input.credentials);
      if (!loginRes.ok) {
        return {
          stage: 'loginAfterRegister',
          registration: regRes.data,
          result: loginRes,
        };
      }

      writeUserWorkspaceCache({
        userId: loginRes.data.session.userId,
        role: loginRes.data.session.role,
        organization: regRes.data.organization,
        updatedAt: new Date().toISOString(),
      });
      setSession(loginRes.data.session);
      setExpiresAt(loginRes.data.expiresAt);
      setCachedOrganization(regRes.data.organization);
      setSessionEpoch((n) => n + 1);

      return {
        stage: 'complete',
        registration: regRes.data,
        result: loginRes,
      };
    },
    [],
  );

  const signOut = useCallback(async () => {
    const res = await v2AuthClient.logout();
    applyUnauthenticatedState('Bạn đã đăng xuất an toàn.', null);
    return res;
  }, [applyUnauthenticatedState]);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
    setSessionError(null);
  }, []);

  return (
    <SessionContext.Provider
      value={{
        session,
        loading,
        expiresAt,
        sessionEpoch,
        sessionError,
        sessionNotice,
        cachedOrganization,
        authMode: v2AuthClient.mode,
        sampleAccounts,
        refreshSession,
        login,
        registerLenderOwner,
        signOut,
        clearSessionNotice,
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
