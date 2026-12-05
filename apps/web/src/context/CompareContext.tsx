import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { COMPARE_STORAGE_KEY } from '../services/previewStore';
import {
  V2_BROADCAST_CHANNEL,
  V2_SYNC_STORAGE_KEY,
} from '../services/v2SessionCache';
import { useToast } from './ToastContext';

const MAX_COMPARE_ITEMS = 3;

interface CompareContextValue {
  selectedIds: string[];
  isSelected: (id: string) => boolean;
  togglePackage: (id: string) => void;
  removePackage: (id: string) => void;
  pruneToValidIds: (validPublicIds: Set<string>) => string[];
  clearCompare: () => void;
  syncFromStorage: () => void;
}

const CompareContext = createContext<CompareContextValue | null>(null);

function loadCompareIds(): string[] {
  try {
    const raw = sessionStorage.getItem(COMPARE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 3)
      : [];
  } catch {
    return [];
  }
}

function saveCompareIds(ids: string[]) {
  try {
    sessionStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage error
  }
}

export function CompareProvider({ children }: { children: ReactNode }) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    loadCompareIds(),
  );
  const { pushToast } = useToast();

  const isSelected = useCallback(
    (id: string) => selectedIds.includes(id),
    [selectedIds],
  );

  const togglePackage = useCallback(
    (id: string) => {
      if (selectedIds.includes(id)) {
        const next = selectedIds.filter((item) => item !== id);
        setSelectedIds(next);
        saveCompareIds(next);
        return;
      }
      if (selectedIds.length >= MAX_COMPARE_ITEMS) {
        pushToast(
          'Chỉ chọn tối đa 3 gói vay để so sánh cùng lúc.',
          'error',
        );
        return;
      }
      const next = [...selectedIds, id];
      setSelectedIds(next);
      saveCompareIds(next);
    },
    [selectedIds, pushToast],
  );

  const removePackage = useCallback(
    (id: string) => {
      const next = selectedIds.filter((item) => item !== id);
      setSelectedIds(next);
      saveCompareIds(next);
    },
    [selectedIds],
  );

  const pruneToValidIds = useCallback(
    (validPublicIds: Set<string>) => {
      const removed = selectedIds.filter((id) => !validPublicIds.has(id));
      if (removed.length > 0) {
        const next = selectedIds.filter((id) => validPublicIds.has(id));
        setSelectedIds(next);
        saveCompareIds(next);
      }
      return removed;
    },
    [selectedIds],
  );

  const clearCompare = useCallback(() => {
    setSelectedIds([]);
    saveCompareIds([]);
  }, []);

  const syncFromStorage = useCallback(() => {
    setSelectedIds(loadCompareIds());
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === COMPARE_STORAGE_KEY || e.key === V2_SYNC_STORAGE_KEY) {
        syncFromStorage();
      }
    };
    window.addEventListener('storage', onStorage);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof window.BroadcastChannel !== 'undefined') {
        channel = new window.BroadcastChannel(V2_BROADCAST_CHANNEL);
        channel.onmessage = () => {
          syncFromStorage();
        };
      }
    } catch {
      // Ignore BroadcastChannel errors
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      channel?.close();
    };
  }, [syncFromStorage]);

  return (
    <CompareContext.Provider
      value={{
        selectedIds,
        isSelected,
        togglePackage,
        removePackage,
        pruneToValidIds,
        clearCompare,
        syncFromStorage,
      }}
    >
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) {
    throw new Error('useCompare must be used inside CompareProvider');
  }
  return ctx;
}
