import type { V2SampleAccount } from '../types/v2Auth';

export interface V2DevDemoCredential {
  email: string;
  password: string;
}

export interface V2DevDemoAutofillPayload {
  configured: boolean;
  accounts: Record<string, V2DevDemoCredential>;
}

export interface SampleAccountSelection {
  email: string;
  password: string;
  hasPassword: boolean;
}

export const MISSING_LOCAL_PASSWORD_GUIDANCE =
  'Tài khoản này chưa có mật khẩu trong cấu hình local. Vui lòng nhập mật khẩu thủ công để đăng nhập.';

/**
 * Pure helper applying a clicked demo tile to login form values.
 * Replaces both email and password cleanly when switching between accounts.
 */
export function applySampleAccountSelection(
  tile: Pick<V2SampleAccount, 'fixtureKey' | 'email'>,
  devAccounts: Record<string, V2DevDemoCredential>,
): SampleAccountSelection {
  const devEntry = devAccounts[tile.fixtureKey];
  if (devEntry && devEntry.email && devEntry.password) {
    return {
      email: devEntry.email,
      password: devEntry.password,
      hasPassword: true,
    };
  }
  return {
    email: devEntry?.email || tile.email,
    password: '',
    hasPassword: false,
  };
}

let inFlightDevAutofill: Promise<V2DevDemoAutofillPayload> | null = null;

/**
 * Loads local demo autofill credentials strictly in Vite dev mode (`import.meta.env.DEV`).
 * In production builds (`vite build`), `import.meta.env.DEV` is statically `false`, so this
 * block is dead-code-eliminated and zero dev credentials or endpoints are bundled.
 */
export async function loadDevDemoAutofill(): Promise<V2DevDemoAutofillPayload> {
  if (!import.meta.env.DEV) {
    return { configured: false, accounts: {} };
  }
  if (inFlightDevAutofill) {
    return inFlightDevAutofill;
  }

  inFlightDevAutofill = (async () => {
    try {
      const res = await fetch('/__fintrust_dev/demo-accounts', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) {
        return { configured: false, accounts: {} };
      }
      const json = (await res.json()) as {
        ok?: boolean;
        data?: Partial<V2DevDemoAutofillPayload>;
      };
      if (!json?.ok || !json.data?.accounts) {
        return { configured: false, accounts: {} };
      }
      return {
        configured: Boolean(json.data.configured),
        accounts: json.data.accounts,
      };
    } catch {
      return { configured: false, accounts: {} };
    } finally {
      inFlightDevAutofill = null;
    }
  })();

  return inFlightDevAutofill;
}
