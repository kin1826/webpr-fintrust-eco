import { pageSnapshots } from './pageSnapshots';
import type { V2Organization, V2Role } from '../types/v2Auth';

export const V2_TOKEN_KEY = 'fintrust.v2.auth.token';
export const V2_EXPIRES_AT_KEY = 'fintrust.v2.auth.expiresAt';
export const V2_EXPECTED_USER_KEY = 'fintrust.v2.auth.userId';
export const V2_USER_CACHE_PREFIX = 'fintrust.v2.userCache.';
export const V2_COMPARE_CACHE_KEY = 'fintrust.preview.compare.v1';
export const V2_LEGACY_API_SESSION_KEY = 'fintrust.demo.api.session';
export const V2_LEGACY_PREVIEW_SESSION_KEY = 'fintrust.preview.session.v1';
export const V2_SYNC_STORAGE_KEY = 'fintrust.v2.auth.sync';
export const V2_BROADCAST_CHANNEL = 'fintrust.v2.auth.channel';

export interface V2UserWorkspaceCache {
  userId: string;
  role: V2Role;
  organization?: V2Organization | null;
  updatedAt: string;
}

export interface V2AuthSyncEvent {
  type: 'LOGOUT' | 'USER_CHANGED' | 'EXPIRED';
  userId: string | null;
  at: number;
}

function safeSessionStorage(): Storage | null {
  try {
    return typeof globalThis.sessionStorage !== 'undefined'
      ? globalThis.sessionStorage
      : null;
  } catch {
    return null;
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== 'undefined'
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function broadcastV2AuthEvent(event: V2AuthSyncEvent): void {
  try {
    if (typeof globalThis.BroadcastChannel !== 'undefined') {
      const ch = new globalThis.BroadcastChannel(V2_BROADCAST_CHANNEL);
      ch.postMessage(event);
      ch.close();
    }
  } catch {
    // Ignore unsupported BroadcastChannel environments
  }

  try {
    const ls = safeLocalStorage();
    if (ls) {
      ls.setItem(V2_SYNC_STORAGE_KEY, JSON.stringify(event));
    }
  } catch {
    // Ignore storage quota/security errors
  }
}

export function readStoredAuthToken(): {
  token: string;
  expiresAt: string | null;
  expectedUserId: string | null;
} | null {
  const ss = safeSessionStorage();
  if (!ss) return null;
  const token = ss.getItem(V2_TOKEN_KEY);
  if (!token) return null;
  return {
    token,
    expiresAt: ss.getItem(V2_EXPIRES_AT_KEY),
    expectedUserId: ss.getItem(V2_EXPECTED_USER_KEY),
  };
}

export function writeStoredAuthToken({
  token,
  expiresAt,
  userId,
}: {
  token: string;
  expiresAt: string;
  userId: string;
}): void {
  const ss = safeSessionStorage();
  if (!ss) return;
  ss.setItem(V2_TOKEN_KEY, token);
  ss.setItem(V2_EXPIRES_AT_KEY, expiresAt);
  ss.setItem(V2_EXPECTED_USER_KEY, userId);
}

export function isTimestampExpired(
  expiresAt: string | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return true;
  return parsed <= nowMs;
}

/**
 * Purges user/tenant caches and session credentials so neither stale
 * tokens nor personal/org views can bleed into a subsequent session or back-tab.
 */
export function clearUserScopedCaches({
  broadcast = false,
  reason = 'LOGOUT',
  nextUserId = null,
}: {
  broadcast?: boolean;
  reason?: V2AuthSyncEvent['type'];
  nextUserId?: string | null;
} = {}): void {
  pageSnapshots.clear();
  const ss = safeSessionStorage();
  if (ss) {
    ss.removeItem(V2_TOKEN_KEY);
    ss.removeItem(V2_EXPIRES_AT_KEY);
    ss.removeItem(V2_EXPECTED_USER_KEY);
    ss.removeItem(V2_COMPARE_CACHE_KEY);
    ss.removeItem(V2_LEGACY_API_SESSION_KEY);
    ss.removeItem(V2_LEGACY_PREVIEW_SESSION_KEY);

    const keysToDelete: string[] = [];
    for (let i = 0; i < ss.length; i += 1) {
      const k = ss.key(i);
      if (k && k.startsWith(V2_USER_CACHE_PREFIX)) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      ss.removeItem(k);
    }
  }

  if (broadcast) {
    broadcastV2AuthEvent({
      type: reason,
      userId: nextUserId,
      at: Date.now(),
    });
  }
}

export function purgeForeignUserCaches(activeUserId: string): void {
  const ss = safeSessionStorage();
  if (!ss) return;
  const expectedKey = `${V2_USER_CACHE_PREFIX}${activeUserId}`;
  const toDelete: string[] = [];
  for (let i = 0; i < ss.length; i += 1) {
    const k = ss.key(i);
    if (k && k.startsWith(V2_USER_CACHE_PREFIX) && k !== expectedKey) {
      toDelete.push(k);
    }
  }
  for (const k of toDelete) {
    ss.removeItem(k);
  }
}

export function readUserWorkspaceCache(
  userId: string,
): V2UserWorkspaceCache | null {
  const ss = safeSessionStorage();
  if (!ss || !userId) return null;
  const raw = ss.getItem(`${V2_USER_CACHE_PREFIX}${userId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as V2UserWorkspaceCache;
    if (!parsed || parsed.userId !== userId) {
      ss.removeItem(`${V2_USER_CACHE_PREFIX}${userId}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeUserWorkspaceCache(cache: V2UserWorkspaceCache): void {
  const ss = safeSessionStorage();
  if (!ss || !cache.userId) return;
  purgeForeignUserCaches(cache.userId);
  try {
    ss.setItem(
      `${V2_USER_CACHE_PREFIX}${cache.userId}`,
      JSON.stringify(cache),
    );
  } catch {
    // Ignore storage error
  }
}
