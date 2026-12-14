import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSession } from '../context/SessionContext';
import { BEFORE_V2_LOGOUT, httpRequestV2 } from '../services/v2AuthClient';
import { readStoredAuthToken } from '../services/v2SessionCache';

interface DraftEntry<T> {
  revision: number;
  data: T | null;
}

interface LocalEntry<T> extends DraftEntry<T> {
  pending: boolean;
}

function normalizePackageDraft<T extends object>(draft: DraftEntry<T> | null): void {
  if (!draft?.data) return;
  function rename(record: unknown, previous: string, current: string) {
    if (!record || typeof record !== 'object' || !Object.hasOwn(record, previous)) return;
    const fields = record as Record<string, unknown>;
    if (!Object.hasOwn(fields, current)) fields[current] = fields[previous];
    delete fields[previous];
  }
  const data = draft.data as Record<string, unknown>;
  rename(data, 'minFhsInput', 'minFtsInput');
  rename(data.suggestion, 'suggestedMinFhs', 'suggestedMinFts');
  rename(data.confirmationState, 'minFhsValue', 'minFtsValue');
}

function readDraft<T>(key: string): LocalEntry<T> | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as LocalEntry<T> | null;
  } catch {
    return null;
  }
}

function storeDraft<T>(key: string, entry: LocalEntry<T>) {
  try {
    localStorage.setItem(key, JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

export function usePackageWizardDraft<T extends object>(routeKey: string, data: T, restore: (data: T) => void) {
  const { session, authMode } = useSession();
  const key = session ? `fintrust.package-wizard.${authMode}.${session.organizationId}.${session.userId}.${routeKey}` : null;
  const path = '/lender/package-wizard-drafts/' + encodeURIComponent(routeKey);
  const remote = authMode === 'api';
  const [ready, setReady] = useState(!key);
  const [message, setMessage] = useState('');
  const [hydrationError, setHydrationError] = useState(false);
  const [reload, setReload] = useState(0);
  const entry = useRef<LocalEntry<T> | null>(null);
  const token = useRef<string | undefined>(undefined);
  const baseline = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const restoreRef = useRef(restore);
  const latestData = useRef(data);
  const mounted = useRef(false);
  const suppression = useRef(false);
  const requestVersion = useRef(0);

  const transmit = useCallback(async (closing = false) => {
    if (!key || !entry.current?.pending) return;
    const value = entry.current;
    const version = ++requestVersion.current;
    if (!remote) {
      if (mounted.current) setMessage('Đã lưu trên trình duyệt');
      return;
    }
    const { result } = await httpRequestV2<DraftEntry<T>>(path, {
      method: 'PUT', token: token.current, body: { revision: value.revision, data: value.data },
      keepalive: closing,
    });
    if (requestVersion.current !== version || entry.current?.revision !== value.revision) return;
    if (result.ok) {
      entry.current = { ...result.data, pending: false };
      storeDraft(key, entry.current);
      if (mounted.current) setMessage(result.data.revision === value.revision
        ? 'Đã lưu bản nháp' : 'Bản nháp có thay đổi từ phiên khác. Tải lại để xem.');
    } else if (mounted.current) {
      setMessage('Chưa đồng bộ. Bản nháp sẽ thử lưu lại khi có kết nối.');
    }
  }, [key, path, remote]);

  useLayoutEffect(() => {
    restoreRef.current = restore;
    latestData.current = data;
  });

  useEffect(() => {
    if (!key) return;
    mounted.current = true;
    token.current = readStoredAuthToken()?.token;
    let active = true;
    const local = readDraft<T>(key);
    normalizePackageDraft(local);
    void (async () => {
      const response = remote ? await httpRequestV2<DraftEntry<T> | null>(path, { token: token.current }) : null;
      if (!active) return;
      if (response && !response.result.ok && !local) {
        setHydrationError(true);
        setMessage('Chưa tải được bản nháp. Thử lại để tiếp tục.');
        return;
      }
      const server = response?.result.ok ? response.result.data : null;
      normalizePackageDraft(server);
      entry.current = local && (local.revision > (server?.revision ?? 0)) ? local
        : server ? { ...server, pending: false } : null;
      if (entry.current) storeDraft(key, entry.current);
      baseline.current = JSON.stringify(entry.current?.data ?? latestData.current);
      if (entry.current?.data) {
        suppression.current = true;
        restoreRef.current(entry.current.data);
      }
      if (entry.current?.pending) void transmit();
      else if (entry.current?.data) setMessage('Đã khôi phục bản nháp');
      setHydrationError(false);
      setReady(true);
    })();
    function flush() {
      clearTimeout(timer.current);
      void transmit(true);
    }
    function onVisibility() {
      if (document.hidden) flush();
      else void transmit();
    }
    function onLogout(event: Event) {
      clearTimeout(timer.current);
      (event as CustomEvent<(operation: Promise<void>) => void>).detail(transmit(true));
    }
    window.addEventListener(BEFORE_V2_LOGOUT, onLogout);
    window.addEventListener('pagehide', flush);
    window.addEventListener('online', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      mounted.current = false;
      flush();
      window.removeEventListener(BEFORE_V2_LOGOUT, onLogout);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('online', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [key, path, reload, remote, transmit]);

  const write = useCallback((value: T | null) => {
    if (!key) return false;
    entry.current = {
      data: value, revision: Math.max(Date.now(), (entry.current?.revision ?? 0) + 1), pending: true,
    };
    const stored = storeDraft(key, entry.current);
    setMessage(stored ? (remote ? 'Đang lưu bản nháp…' : 'Đã lưu trên trình duyệt') : 'Đang thử lưu vào máy chủ…');
    return stored;
  }, [key, remote]);

  useLayoutEffect(() => {
    if (!key || !ready) return;
    const signature = JSON.stringify(data);
    if (suppression.current || !baseline.current) {
      suppression.current = false;
      baseline.current = signature;
      return;
    }
    if (baseline.current === signature) return;
    baseline.current = signature;
    write(data);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void transmit(); }, 500);
  }, [data, key, ready, transmit, write]);

  return {
    ready, message, hydrationError,
    retry: () => { setHydrationError(false); setReload(value => value + 1); },
    save: async () => {
      if (!key || !ready) return;
      if (!entry.current?.data) write(data);
      clearTimeout(timer.current);
      await transmit();
    },
    clear: () => {
      suppression.current = true;
      clearTimeout(timer.current);
      write(null);
      void transmit();
    },
  };
}
