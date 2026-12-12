import { useCallback, useEffect, useLayoutEffect, useState, type SetStateAction } from 'react';
import { useSession } from '../context/SessionContext';
import { pageSnapshots } from '../services/pageSnapshots';

function useSnapshotKey(resource: string) {
  const { session, authMode } = useSession();
  const generation = pageSnapshots.generation();
  const key = session ? JSON.stringify([generation, authMode, session.userId, session.role, session.organizationId, resource]) : null;
  return { key, generation };
}

export function usePageSnapshot<T>(resource: string, initial: T) {
  const { key, generation } = useSnapshotKey(resource);
  const [state, setState] = useState<{ key: string | null; value: T }>();
  const value = state?.key === key ? state.value : key ? pageSnapshots.read<T>(key) ?? initial : initial;
  const setValue = useCallback((action: SetStateAction<T>) => {
    if (!key || generation !== pageSnapshots.generation()) return;
    const previous = pageSnapshots.read<T>(key);
    const next = typeof action === 'function' ? (action as (old: T) => T)(previous ?? initial) : action;
    pageSnapshots.write(key, next);
    setState({ key, value: next });
  }, [key, generation, initial]);
  return [value, setValue] as const;
}

export function useBackgroundRefresh(refresh: () => Promise<void>, interval = 12000) {
  useEffect(() => {
    let pending = false;
    let stopped = false;
    const check = async () => {
      if (pending || stopped || document.hidden) return;
      pending = true;
      try { await refresh(); } finally { pending = false; }
    };
    void check();
    const timer = window.setInterval(() => void check(), interval);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, [refresh, interval]);
}


export function usePageScroll(resource: string, ready: boolean) {
  const { key, generation } = useSnapshotKey('scroll:'+resource);
  useLayoutEffect(() => {
    if (!key || !ready) return;
    window.scrollTo(0, pageSnapshots.read<number>(key) ?? 0);
    const save = () => {
      if (generation === pageSnapshots.generation()) pageSnapshots.write(key, window.scrollY);
    };
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, [key, generation, ready]);
}
