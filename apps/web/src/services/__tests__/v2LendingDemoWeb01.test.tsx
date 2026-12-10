import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { SessionProvider } from '../../context/SessionContext';
import { ToastProvider } from '../../context/ToastContext';
import { LenderPackagesPanel } from '../../pages/portal/LenderPackagesPanel';
import { v2AuthFixture } from '../v2AuthFixture';
import { v2HttpPhase04Client } from '../v2Phase04Client';
import {
  resetPhase04FixtureForTest,
  v2Phase04Fixture,
} from '../v2Phase04Fixture';
import {
  clearUserScopedCaches,
  writeStoredAuthToken,
} from '../v2SessionCache';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
}

beforeEach(() => {
  vi.stubGlobal('sessionStorage', new MemoryStorage());
  vi.stubGlobal('localStorage', new MemoryStorage());
  resetPhase04FixtureForTest();
  clearUserScopedCaches({ broadcast: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WEB-01 5-step package wizard, expectations, policy freeze, and hide lifecycle', () => {
  it('supports expectations fingerprint, PATCH draft, AUTO policy consent, policy read, and hide in fixture', async () => {
    const login = await v2AuthFixture.login({
      email: 'user-hd-owner+demo@gmail.com',
      password: 'fixture-password-123',
    });
    expect(login.ok).toBe(true);
    if (!login.ok) return;
    writeStoredAuthToken({
      token: login.data.token,
      expiresAt: login.data.expiresAt,
      userId: login.data.session.userId,
    });

    const base = {
      name: 'FinTrust Demo Hải Đăng',
      productType: 'Tín chấp',
      minAmountVnd: 1_000_000,
      maxAmountVnd: 50_000_000,
      minTermMonths: 6,
      maxTermMonths: 24,
      annualInterestPct: 12,
      repaymentMethod: 'EQUAL_PRINCIPAL' as const,
      conditions: 'Dữ liệu mô phỏng.',
      expectations: 'Thu nhập đủ để trả theo lịch.',
    };

    const sug = await v2Phase04Fixture.suggestFhsFloor(base);
    expect(sug.ok).toBe(true);
    if (!sug.ok) return;

    // Changing expectations invalidates fingerprint -> FHS_SUGGESTION_STALE
    const staleByExpectation = await v2Phase04Fixture.createPackageVersion(
      {
        packageId: null,
        ...base,
        expectations: 'Yêu cầu rủi ro rất thấp.',
        minFhs: sug.data.suggestedMinFhs,
        floorConfirmed: true,
        suggestionFingerprint: sug.data.suggestionFingerprint,
      },
      'w01-stale-exp',
    );
    expect(staleByExpectation.ok).toBe(false);
    if (!staleByExpectation.ok) {
      expect(staleByExpectation.error.code).toBe('FHS_SUGGESTION_STALE');
    }

    // Create MANUAL draft first
    const draft = await v2Phase04Fixture.createPackageVersion(
      {
        packageId: null,
        ...base,
        minFhs: sug.data.suggestedMinFhs,
        floorConfirmed: true,
        suggestionFingerprint: sug.data.suggestionFingerprint,
        disbursementMode: 'MANUAL',
      },
      'w01-draft-1',
    );
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;

    // PATCH draft to AUTO with rules
    const patched = await v2Phase04Fixture.updatePackageVersion(
      draft.data.packageVersionId,
      {
        packageId: draft.data.id,
        ...base,
        minFhs: 84,
        floorConfirmed: true,
        disbursementMode: 'AUTO',
        rules: {
          minCashFlow: 88,
          minRepaymentCapacity: 70,
          maxMonthlyObligationVnd: 5_000_000,
          maxActiveOverdueDays: 0,
          maxLateInstallments: 1,
        },
      },
      'w01-patch-1',
    );
    expect(patched.ok).toBe(true);
    if (!patched.ok) return;
    expect(patched.data.disbursementMode).toBe('AUTO');
    expect(patched.data.minFhs).toBe(84);

    // Publish AUTO without automaticDelegationAccepted fails validation
    const missingAutoConsent = await v2Phase04Fixture.publishPackageVersion(
      patched.data.packageVersionId,
      'w01-pub-fail',
      {
        policyVersion: 'LENDING-DEMO-POLICY-1',
        policyAccepted: true,
        automaticDelegationAccepted: false,
      },
    );
    expect(missingAutoConsent.ok).toBe(false);

    // Publish AUTO with full consent succeeds & freezes policy
    const published = await v2Phase04Fixture.publishPackageVersion(
      patched.data.packageVersionId,
      'w01-pub-ok',
      {
        policyVersion: 'LENDING-DEMO-POLICY-1',
        policyAccepted: true,
        automaticDelegationAccepted: true,
      },
    );
    expect(published.ok).toBe(true);

    const policy = await v2Phase04Fixture.getPackageVersionPolicy(
      patched.data.packageVersionId,
    );
    expect(policy.ok).toBe(true);
    if (policy.ok) {
      expect(policy.data.policyVersion).toBe('LENDING-DEMO-POLICY-1');
      expect(policy.data.disbursementMode).toBe('AUTO');
      expect(policy.data.automaticDelegationAccepted).toBe(true);
      expect(policy.data.syncStatus).toBe('SYNCED');
    }

    // Hide published version
    const hidden = await v2Phase04Fixture.hidePackageVersion(
      patched.data.packageVersionId,
      'w01-hide-1',
    );
    expect(hidden.ok).toBe(true);
    if (hidden.ok) {
      expect(hidden.data.status).toBe('HIDDEN');
    }
  });

  it('wires HTTP client endpoints for PATCH draft, policy read, publish consent, and hide', async () => {
    writeStoredAuthToken({
      token: 'tok-w01',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      userId: 'user-owner-1',
    });

    const fetchMock = vi.fn(
      async (_url: string, _init: { method: string; body?: string }) => ({
        status: 200,
        json: async () => ({ ok: true, data: {} }),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await v2HttpPhase04Client.lender.updatePackageVersion(
      'ver-1',
      {
        packageId: 'pkg-1',
        name: 'Gói Demo',
        minAmountVnd: 10_000_000,
        maxAmountVnd: 50_000_000,
        minTermMonths: 6,
        maxTermMonths: 24,
        annualInterestPct: 12,
        repaymentMethod: 'EQUAL_PRINCIPAL',
        expectations: 'Thu nhập ổn định',
        disbursementMode: 'AUTO',
        minFhs: 84,
        floorConfirmed: true,
      },
      'idem-patch',
    );
    await v2HttpPhase04Client.lender.getPackageVersionPolicy('ver-1');
    await v2HttpPhase04Client.lender.publishPackageVersion(
      'ver-1',
      {
        policyVersion: 'LENDING-DEMO-POLICY-1',
        policyAccepted: true,
        automaticDelegationAccepted: true,
      },
      'idem-pub',
    );
    await v2HttpPhase04Client.lender.hidePackageVersion('ver-1', 'idem-hide');

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v2/lender/package-versions/ver-1');
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v2/lender/package-versions/ver-1/policy');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v2/lender/package-versions/ver-1/publish');
    expect(fetchMock.mock.calls[3][0]).toBe('/api/v2/lender/package-versions/ver-1/hide');
  });

  it('renders 5-step wizard shell on LenderPackagesPanel', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/lender/packages']}>
        <ToastProvider>
          <SessionProvider>
            <LenderPackagesPanel />
          </SessionProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('Trình tạo gói vay 5 bước');
    expect(html).toContain('LENDING-DEMO-POLICY-1');
    expect(html).toContain('Bước 1/5');
  });
});
